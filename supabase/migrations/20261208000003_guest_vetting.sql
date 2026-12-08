-- Guest vetting (owner, 2026-12-08), Admin → Guest Invites & Applications:
--   * Background Check: a checklist per guest (who ticked each item, when, and a note), a findings box, and an
--     Approve / Disapprove decision. Only an approved background check moves a guest on to the Interviews.
--   * Interviews: a comment per interview. A guest moves on to the Final Vote once two interviews are done and approved.
--   * Final Vote: each person on the Management list casts their own vote; the majority decides.
--   * Archive: past guests can be put away (and brought back) so the list shows the ones still in progress.
--   * New member announcement to all members ("Not needed" can be pressed instead).
--   * Management list: who gets the guest update emails besides the Membership Committee (Laura and Bob).
--   * Attendance: an admin can correct "Late" (like "Left early").
-- Additive: new tables and nullable / defaulted columns only. One data update at the end (see there).

-- Background Check ---------------------------------------------------------------------------------------------------
create table if not exists public.guest_background_checks (
  guest_id uuid not null references public.guest_requests (id) on delete cascade,
  item text not null check (item ~ '^[a-z_]{2,40}$'),
  checked_at timestamptz not null default now(),
  checked_by uuid references public.profiles (id) on delete set null,
  note text check (char_length(note) <= 1000),
  primary key (guest_id, item)
);
comment on table public.guest_background_checks is 'Background Check items ticked for a guest (owner, 2026-12-08): who checked, when, and what they found.';
create index if not exists guest_background_checks_by_idx on public.guest_background_checks (checked_by);
alter table public.guest_background_checks enable row level security;
create policy guest_background_checks_admin on public.guest_background_checks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.guest_background_checks from anon;
grant select, insert, update, delete on public.guest_background_checks to authenticated;

alter table public.guest_requests
  add column if not exists background_notes text check (char_length(background_notes) <= 4000),
  add column if not exists background_decision text check (background_decision in ('approve', 'disapprove')),
  add column if not exists background_decided_at timestamptz,
  add column if not exists background_decided_by uuid references public.profiles (id) on delete set null,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles (id) on delete set null,
  add column if not exists announce_dismissed_at timestamptz;
comment on column public.guest_requests.background_decision is 'Background Check result (owner, 2026-12-08); approve moves the guest on to the Interviews.';
comment on column public.guest_requests.archived_at is 'Put away from the guest list (owner, 2026-12-08); shown under Archived guests.';
create index if not exists guest_requests_background_by_idx on public.guest_requests (background_decided_by);
create index if not exists guest_requests_archived_by_idx on public.guest_requests (archived_by);

-- Interviews: a comment per interview --------------------------------------------------------------------------------
alter table public.guest_interviews add column if not exists comment text check (char_length(comment) <= 2000);

-- Final Vote: one vote per person on the Management list -------------------------------------------------------------
create or replace function public.is_final_voter()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (select 1 from public.leadership l where l.profile_id = auth.uid());
$$;
revoke all on function public.is_final_voter() from public, anon;
grant execute on function public.is_final_voter() to authenticated;

create table if not exists public.guest_final_votes (
  guest_id uuid not null references public.guest_requests (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  vote text not null check (vote in ('approve', 'disapprove')),
  voted_at timestamptz not null default now(),
  primary key (guest_id, voter_id)
);
comment on table public.guest_final_votes is 'Final Vote (owner, 2026-12-08): each person on the Management list votes for themselves; the majority decides.';
create index if not exists guest_final_votes_voter_idx on public.guest_final_votes (voter_id);
alter table public.guest_final_votes enable row level security;
create policy guest_final_votes_read on public.guest_final_votes for select to authenticated using (public.is_admin());
-- Only your own vote, and only if you are on the Management list. Any admin may clear votes (Undo of a decision).
create policy guest_final_votes_insert on public.guest_final_votes for insert to authenticated
  with check (voter_id = auth.uid() and public.is_final_voter());
create policy guest_final_votes_update on public.guest_final_votes for update to authenticated
  using (voter_id = auth.uid() and public.is_final_voter()) with check (voter_id = auth.uid() and public.is_final_voter());
create policy guest_final_votes_delete on public.guest_final_votes for delete to authenticated using (public.is_admin());
revoke all on public.guest_final_votes from anon;
grant select, insert, update, delete on public.guest_final_votes to authenticated;

-- Management list: guest update emails beyond the Membership Committee ------------------------------------------------
alter table public.leadership add column if not exists guest_updates boolean not null default false;
comment on column public.leadership.guest_updates is 'Also gets the guest update emails the Membership Committee gets (owner, 2026-12-08).';

-- Attendance: an admin's "Late" correction ------------------------------------------------------------------------------
alter table public.attendance add column if not exists late_override text check (late_override in ('yes', 'no'));
comment on column public.attendance.late_override is 'Admin correction of Late (owner, 2026-12-08): yes = late, no = not late, null = go by Zoom.';

-- Data -----------------------------------------------------------------------------------------------------------------
-- Guests in Interviews with no interview marked done yet go back one step, to the new Background Check.
update public.guest_requests g
   set pipeline_stage = 'application_done', stage_changed_at = now()
 where g.pipeline_stage = 'interview'
   and g.one_on_ones_done_at is null
   and g.background_decision is null
   and not exists (select 1 from public.guest_interviews i where i.guest_id = g.id and i.done_at is not null);
