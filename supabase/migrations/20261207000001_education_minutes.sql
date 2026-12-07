-- Speaker 1 can give a 10-minute business presentation instead of the 5-minute educator talk (owner, 2026-12-07).
-- The 2027 speaker schedule has three such meetings (Mar 1, Apr 12, Apr 26). The length belongs to the meeting, so it
-- stays when an admin reassigns the slot or a member claims it. Additive: every existing meeting keeps 5.
alter table public.meetings
  add column if not exists education_minutes smallint not null default 5
  constraint meetings_education_minutes_check check (education_minutes in (5, 10));

comment on column public.meetings.education_minutes is
  'Length of the first speaker slot (slot ''education''): 5 = 5-minute educator talk, 10 = 10-minute business presentation.';

-- Visitors read meetings through column grants (20261028000003); give them this column too.
grant select (education_minutes) on public.meetings to anon, authenticated;
