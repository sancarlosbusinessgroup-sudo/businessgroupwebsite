-- Closed business dollars are seen only by the member who gave it, the member who received it and the four Super
-- Admins; members and the public see the group's total only (owner, 2026-12-05; builds on
-- 20261204000004_closed_business_super_admins). The number of closed business still counts (BARP Champion point,
-- Closed business leaderboard).
-- The champion points saved in champion_awards / meeting_champions (readable by everyone) included the champion's
-- closed business dollars ("closedAmount"). That key is removed now and stripped from anything saved later.
-- No table or column is dropped.

create or replace function public.strip_closed_amount()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.points is not null and jsonb_typeof(new.points) = 'object' then
    new.points := new.points - 'closedAmount';
  end if;
  return new;
end $function$;
revoke all on function public.strip_closed_amount() from public, anon, authenticated;

drop trigger if exists champion_awards_strip_closed_amount on public.champion_awards;
create trigger champion_awards_strip_closed_amount before insert or update of points on public.champion_awards
  for each row execute function public.strip_closed_amount();
drop trigger if exists meeting_champions_strip_closed_amount on public.meeting_champions;
create trigger meeting_champions_strip_closed_amount before insert or update of points on public.meeting_champions
  for each row execute function public.strip_closed_amount();

update public.champion_awards set points = points - 'closedAmount' where points ? 'closedAmount';
update public.meeting_champions set points = points - 'closedAmount' where points ? 'closedAmount';
