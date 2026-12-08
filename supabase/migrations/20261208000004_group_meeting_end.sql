-- "Group meeting ended" (owner, 2026-12-08). Zoom often stays open after the group meeting for the management meeting,
-- or the meeting finishes early, so "Left early" is judged against the time the group meeting really ended. Whoever runs
-- the slides presses "Group meeting ended" on the slides' bottom bar while the meeting is on; an admin can also type the
-- time on Admin → Attendance. Members' presses go through a server action that checks the meeting is on; only admins write
-- directly. Additive: one new table.

create table if not exists public.meeting_group_ends (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  ended_at timestamptz not null,
  ended_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
comment on table public.meeting_group_ends is 'When the group meeting really ended (owner, 2026-12-08); "Left early" is judged against it.';
create index if not exists meeting_group_ends_by_idx on public.meeting_group_ends (ended_by);
alter table public.meeting_group_ends enable row level security;
create policy meeting_group_ends_read on public.meeting_group_ends for select to authenticated
  using (public.is_approved_member() or public.is_admin());
create policy meeting_group_ends_admin on public.meeting_group_ends for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.meeting_group_ends from anon;
grant select, insert, update, delete on public.meeting_group_ends to authenticated;
