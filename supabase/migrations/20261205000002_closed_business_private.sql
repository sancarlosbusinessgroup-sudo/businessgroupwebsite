-- Closed business is seen only by the member who gave it, the member who received it and the four Super Admins
-- (owner, 2026-12-05; builds on 20261204000004_closed_business_super_admins). Two leaks closed here:
--  1. leaderboard() gave every member a per-member ranking of closed business counts (not shown on screen, but readable
--     through the database API). Closed business is now left out; members keep the group totals only.
--  2. The champion points saved in champion_awards / meeting_champions (readable by everyone) included the champion's
--     closed business count and dollars. Those two keys are removed now and stripped from anything saved later.
-- No table or column is dropped.

create or replace function public.leaderboard(p_from date default null, p_to date default null, p_limit integer default 5)
returns table (metric text, rank integer, profile_id uuid, first_name text, last_name text, value bigint)
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not public.is_approved_member() then
    raise exception 'members only' using errcode = '42501';
  end if;
  return query
  with c as (select * from public.period_counts(p_from, p_to)),
  m as (
    select 'one_on_ones'::text as metric, c.profile_id, c.first_name, c.last_name, c.one_on_ones as value from c
    union all select 'referrals', c.profile_id, c.first_name, c.last_name, c.referrals_given from c
    union all select 'visitors', c.profile_id, c.first_name, c.last_name, c.visitors_brought from c
  ),
  ranked as (
    select m.*, row_number() over (partition by m.metric order by m.value desc, m.first_name, m.last_name)::int as rn
    from m where m.value > 0
  )
  select r.metric, r.rn, r.profile_id, r.first_name, r.last_name, r.value
  from ranked r
  where r.rn <= least(greatest(coalesce(p_limit, 5), 1), 20)
  order by array_position(array['one_on_ones', 'referrals', 'visitors'], r.metric), r.rn;
end $function$;

create or replace function public.strip_closed_points()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.points is not null and jsonb_typeof(new.points) = 'object' then
    new.points := new.points - 'closed' - 'closedAmount';
  end if;
  return new;
end $function$;
revoke all on function public.strip_closed_points() from public, anon, authenticated;

drop trigger if exists champion_awards_strip_closed on public.champion_awards;
create trigger champion_awards_strip_closed before insert or update of points on public.champion_awards
  for each row execute function public.strip_closed_points();
drop trigger if exists meeting_champions_strip_closed on public.meeting_champions;
create trigger meeting_champions_strip_closed before insert or update of points on public.meeting_champions
  for each row execute function public.strip_closed_points();

update public.champion_awards set points = points - 'closed' - 'closedAmount' where points ?| array['closed', 'closedAmount'];
update public.meeting_champions set points = points - 'closed' - 'closedAmount' where points ?| array['closed', 'closedAmount'];
