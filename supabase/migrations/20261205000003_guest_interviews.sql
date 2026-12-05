-- Interviews column on Admin → Guest Invites & Applications (owner, 2026-12-05): three interviewers per guest, each
-- chosen from the Management list, each with "Interview Done" and an Approve / Disapprove decision.
-- Additive only: one new table with its indexes, trigger and policy. Nothing is dropped or rewritten.

create table if not exists public.guest_interviews (
  guest_id uuid not null references public.guest_requests (id) on delete cascade,
  seat smallint not null check (seat between 1 and 3),
  interviewer_id uuid references public.profiles (id) on delete set null,
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  decision text check (decision in ('approve', 'disapprove')),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (guest_id, seat),
  -- A decision is recorded only for an interview that is marked done.
  check (decision is null or done_at is not null)
);
comment on table public.guest_interviews is 'A guest''s three interviews (owner, 2026-12-05): the interviewer from Management, interview done, and approve / disapprove.';
comment on column public.guest_interviews.seat is 'Interviewer 1, 2 or 3 of the guest.';

-- The same person is not two of a guest's interviewers.
create unique index if not exists guest_interviews_one_seat_each on public.guest_interviews (guest_id, interviewer_id) where interviewer_id is not null;
create index if not exists guest_interviews_interviewer_idx on public.guest_interviews (interviewer_id);
create index if not exists guest_interviews_done_by_idx on public.guest_interviews (done_by);
create index if not exists guest_interviews_decided_by_idx on public.guest_interviews (decided_by);

create trigger guest_interviews_touch before update on public.guest_interviews
  for each row execute function public.touch_updated_at();

alter table public.guest_interviews enable row level security;

-- Management (admins) only, like the rest of the guest steps.
create policy guest_interviews_admin on public.guest_interviews for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.guest_interviews from anon;
grant select, insert, update, delete on public.guest_interviews to authenticated;
