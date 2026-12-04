-- Admin → Email Blast (owner, 2026-12-05): custom emails that admins (the Management Team) write and send to members.
-- Additive only: one new table. Each person's delivery is in email_log (kind 'email_blast', dedupe_key = blast id).

create table if not exists public.email_blasts (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (char_length(btrim(subject)) between 1 and 150),
  heading text check (heading is null or char_length(heading) <= 150),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  button_label text check (button_label is null or char_length(button_label) <= 50),
  button_url text check (button_url is null or char_length(button_url) <= 1000),
  greeting boolean not null default true,
  audience text not null check (audience in ('members', 'management', 'selected')),
  -- The members picked when audience = 'selected', and any extra addresses typed in.
  selected_ids uuid[] not null default '{}',
  extra_emails text[] not null default '{}' check (cardinality(extra_emails) <= 100),
  recipient_count int not null default 0 check (recipient_count >= 0),
  sent_by uuid references public.profiles (id) on delete set null default auth.uid(),
  sent_by_name text not null check (char_length(sent_by_name) between 1 and 120),
  created_at timestamptz not null default now()
);
comment on table public.email_blasts is 'Custom emails sent from Admin → Email Blast. Who got each one, and whether it was delivered, is in email_log.';

create index if not exists email_blasts_created_idx on public.email_blasts (created_at desc);
create index if not exists email_blasts_sent_by_idx on public.email_blasts (sent_by);

alter table public.email_blasts enable row level security;

-- Every admin reads the history; an admin records only blasts they send themselves. No edits or deletes.
create policy email_blasts_admin_read on public.email_blasts for select to authenticated using (public.is_admin());
create policy email_blasts_admin_insert on public.email_blasts for insert to authenticated
  with check (public.is_admin() and sent_by = auth.uid());

revoke all on public.email_blasts from anon;
revoke update, delete, truncate on public.email_blasts from authenticated;
grant select, insert on public.email_blasts to authenticated;
