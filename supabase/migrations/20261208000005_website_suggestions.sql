-- Website change suggestions (owner, 2026-12-08). Members (admins too) send an idea or a problem about the website from
-- the "Suggest a Website Change" pop-up (Support menu, and the Contact Us page). The website team checks new ones every
-- day (a scheduled check reads the rows with status 'new' and marks them 'seen'). No email is sent.
-- Additive: one new table.

create table if not exists public.website_suggestions (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'change' check (kind in ('problem', 'change', 'new')),
  area text check (area is null or char_length(area) <= 200),
  suggestion text not null check (char_length(btrim(suggestion)) between 1 and 4000),
  -- The page the member was on when they opened the pop-up (a site path like /meetings).
  page_path text check (page_path is null or char_length(page_path) <= 300),
  submitted_by uuid references public.profiles (id) on delete set null default auth.uid(),
  submitter_name text not null check (char_length(submitter_name) between 1 and 120),
  status text not null default 'new' check (status in ('new', 'seen', 'done', 'declined')),
  checked_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now()
);
comment on table public.website_suggestions is
  'Website change suggestions from the "Suggest a Website Change" pop-up (owner, 2026-12-08). Checked daily; status new → seen → done/declined.';

create index if not exists website_suggestions_status_idx on public.website_suggestions (status, created_at desc);
create index if not exists website_suggestions_by_idx on public.website_suggestions (submitted_by);

alter table public.website_suggestions enable row level security;

-- Approved members add their own, always as 'new'. Members see the ones they sent; Super Admins see and update all.
create policy website_suggestions_insert on public.website_suggestions for insert to authenticated
  with check (public.is_approved_member() and submitted_by = auth.uid() and status = 'new' and checked_at is null and notes is null);
create policy website_suggestions_read on public.website_suggestions for select to authenticated
  using (submitted_by = auth.uid() or public.is_owner());
create policy website_suggestions_owner_update on public.website_suggestions for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

revoke all on public.website_suggestions from anon;
revoke delete, truncate on public.website_suggestions from authenticated;
grant select, insert, update on public.website_suggestions to authenticated;
