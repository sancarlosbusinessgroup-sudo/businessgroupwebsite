-- One-on-ones count as soon as they are reported (owner, 2026-12-03: "one-to-one don't need to be confirmed").
-- Every new one-on-one is saved already confirmed, so it counts at once, once for each of the two members,
-- in the stats, leaderboards, BARP Champion and the meeting slides. The other member no longer confirms it.
-- The same-day rule stays: the same two members can't report the same day twice (no double counting).
-- Admins can still untick "Confirmed (counts)" on Admin → Members to stop one counting.

-- The insert policy required confirmed_at to be empty; the trigger below fills it, so that check goes.
alter policy oneonones_insert on public.one_on_ones
  with check (reporter_id = auth.uid() and public.is_approved_member()
    and exists (select 1 from public.profiles p where p.id = partner_id and p.status = 'approved'));

create or replace function public.one_on_one_counts_on_report()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  new.confirmed_at := now();
  return new;
end $$;

create trigger one_on_ones_counts_on_report
  before insert on public.one_on_ones
  for each row execute function public.one_on_one_counts_on_report();

-- One-on-ones still waiting for the other member count from when they were reported.
update public.one_on_ones set confirmed_at = created_at where confirmed_at is null;
