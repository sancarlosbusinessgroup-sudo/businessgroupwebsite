-- Member Recap extras (owner, 2026-12-08):
--   * Remove a visitor the site listed automatically (they asked to visit but didn't come): they leave the recap and
--     don't get it by email.
--   * A message of the admin's own at the bottom of the recap, with download links to forms uploaded to the website.
-- Additive: two new tables and a private storage bucket. Nothing is dropped or rewritten.

-- One row per meeting with the admin's choices for that meeting's recap.
create table if not exists public.meeting_recap_options (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  -- Visitors left out: 'g:<guest request id>' or 'z:<zoom participant id>'.
  hidden_visitors text[] not null default '{}',
  message_title text check (char_length(message_title) <= 120),
  message text check (char_length(message) <= 5000),
  -- Uploaded files linked under the message, in this order.
  file_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
comment on table public.meeting_recap_options is 'Member Recap choices per meeting (owner, 2026-12-08): visitors left out, the closing message and its download links.';
create index if not exists meeting_recap_options_updated_by_idx on public.meeting_recap_options (updated_by);
alter table public.meeting_recap_options enable row level security;
create policy meeting_recap_options_admin on public.meeting_recap_options for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.meeting_recap_options from anon;
grant select, insert, update, delete on public.meeting_recap_options to authenticated;

-- Forms and other files admins upload to link from the recap. Anyone with the link can download them (the recap also
-- goes to visitors), through /files/<id>; the storage itself stays private.
create table if not exists public.recap_files (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  storage_path text not null unique check (char_length(storage_path) <= 300),
  file_name text not null check (char_length(file_name) <= 200),
  content_type text not null check (char_length(content_type) <= 120),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null
);
comment on table public.recap_files is 'Files admins uploaded for the Member Recap (owner, 2026-12-08), downloadable at /files/<id>.';
create index if not exists recap_files_created_by_idx on public.recap_files (created_by);
alter table public.recap_files enable row level security;
create policy recap_files_admin on public.recap_files for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.recap_files from anon;
grant select, insert, update, delete on public.recap_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recap-files', 'recap-files', false, 20971520, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'text/plain'
])
on conflict (id) do nothing;

create policy recap_files_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'recap-files' and public.is_admin());
create policy recap_files_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recap-files' and public.is_admin());
create policy recap_files_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'recap-files' and public.is_admin());
