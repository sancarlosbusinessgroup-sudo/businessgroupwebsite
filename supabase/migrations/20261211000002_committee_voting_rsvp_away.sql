-- Owner, 2026-12-11 (after the Membership Committee walkthrough of 2026-12-10):
--   * Voting: only the three Membership Committee members vote, and all three must approve. Three named subs can vote
--     in place of a committee member who is away. Who votes and who subs is set on Admin → Management
--     (leadership.guest_vote). Each vote fills one committee member's seat (guest_final_votes.seat_id): their own,
--     or, for a sub, the seat of the committee member they stand in for.
--   * RSVP: besides "Can attend" / "Can't attend", a member can say they are sending a team member or an outside
--     substitute (rsvps.sending), so it can be counted.
--   * Attendance: "Away" (camera and microphone off for a long time) set by hand, and whether the attendance choice
--     was set by hand, so fetching from Zoom again does not overwrite it.
-- Additive: new nullable / defaulted columns, one new function, existing policies changed with ALTER POLICY.

-- Voting --------------------------------------------------------------------------------------------------------------
alter table public.leadership add column if not exists guest_vote text check (guest_vote in ('voter', 'sub'));
comment on column public.leadership.guest_vote is
  'Voting on new members (owner, 2026-12-11): voter = one of the three who vote (all must approve); sub = may vote in place of a voter who is away.';

alter table public.guest_final_votes add column if not exists seat_id uuid references public.profiles (id) on delete cascade;
update public.guest_final_votes set seat_id = voter_id where seat_id is null;
alter table public.guest_final_votes alter column seat_id set not null;
comment on column public.guest_final_votes.seat_id is
  'Whose seat this vote fills (owner, 2026-12-11): the voter themselves, or the committee member a sub stands in for.';
create unique index if not exists guest_final_votes_seat_key on public.guest_final_votes (guest_id, seat_id);
create index if not exists guest_final_votes_seat_idx on public.guest_final_votes (seat_id);

-- Who may vote at all: an admin who is a voter or a sub.
create or replace function public.is_final_voter()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (select 1 from public.leadership l where l.profile_id = auth.uid() and l.guest_vote is not null);
$$;

-- Which seat the signed-in admin may fill: a voter only their own; a sub any voter's seat.
create or replace function public.can_take_vote_seat(p_seat uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and (
    (p_seat = auth.uid() and exists (select 1 from public.leadership l where l.profile_id = auth.uid() and l.guest_vote = 'voter'))
    or (
      exists (select 1 from public.leadership l where l.profile_id = auth.uid() and l.guest_vote = 'sub')
      and exists (select 1 from public.leadership s where s.profile_id = p_seat and s.guest_vote = 'voter')
    )
  );
$$;
revoke all on function public.can_take_vote_seat(uuid) from public, anon;
grant execute on function public.can_take_vote_seat(uuid) to authenticated;

alter policy guest_final_votes_insert on public.guest_final_votes
  with check (voter_id = auth.uid() and public.can_take_vote_seat(seat_id));
alter policy guest_final_votes_update on public.guest_final_votes
  using (voter_id = auth.uid() and public.is_final_voter())
  with check (voter_id = auth.uid() and public.can_take_vote_seat(seat_id));

-- RSVP: sending someone ---------------------------------------------------------------------------------------------
alter table public.rsvps add column if not exists sending text check (sending in ('team_member', 'substitute'));
comment on column public.rsvps.sending is
  'Owner, 2026-12-11: the member can''t attend and sends a team member (same business) or an outside substitute.';
do $$ begin
  alter table public.rsvps add constraint rsvps_sending_not_attending check (sending is null or attending = false);
exception when duplicate_object then null; end $$;

-- Attendance: Away, and choices set by hand ---------------------------------------------------------------------------
alter table public.attendance
  add column if not exists away boolean not null default false,
  add column if not exists status_by_hand boolean not null default false;
comment on column public.attendance.away is
  'Owner, 2026-12-11: set by hand when a member was on Zoom but away (camera and microphone off). Zoom does not report this.';
comment on column public.attendance.status_by_hand is
  'Owner, 2026-12-11: an admin set the attendance choice by hand; fetching from Zoom again keeps it.';
