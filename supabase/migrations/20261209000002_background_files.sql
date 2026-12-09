-- Background Check files (owner, 2026-12-09), Admin → Guest Invites & Applications → Background Check pop-up:
-- admins attach screenshots and documents to each checklist item (item = the item's key) or to the whole check
-- (item is null, shown under Findings), or add a link instead (for example a file in the Management team's Google
-- Drive folder). Files go to a private bucket that only admins can read; the site opens them with a short-lived link.
-- Additive: one new table and one new bucket.

create table if not exists public.guest_background_files (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guest_requests (id) on delete cascade,
  item text check (item ~ '^[a-z_]{2,40}$'),
  title text not null check (char_length(title) between 1 and 200),
  storage_path text unique check (char_length(storage_path) <= 300),
  url text check (char_length(url) <= 2000 and url ~* '^https://'),
  content_type text check (char_length(content_type) <= 120),
  size_bytes integer check (size_bytes between 1 and 20971520),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  -- Either an uploaded file or a link, never both.
  check ((storage_path is not null) <> (url is not null))
);
comment on table public.guest_background_files is 'Screenshots, documents and links attached to a guest''s Background Check (owner, 2026-12-09); item null = the whole check.';
create index if not exists guest_background_files_guest_idx on public.guest_background_files (guest_id);
create index if not exists guest_background_files_by_idx on public.guest_background_files (created_by);
alter table public.guest_background_files enable row level security;
create policy guest_background_files_admin on public.guest_background_files for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.guest_background_files from anon;
grant select, insert, update, delete on public.guest_background_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('background-files', 'background-files', false, 20971520, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'text/plain'
])
on conflict (id) do nothing;

create policy background_files_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'background-files' and public.is_admin());
create policy background_files_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'background-files' and public.is_admin());
create policy background_files_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'background-files' and public.is_admin());
