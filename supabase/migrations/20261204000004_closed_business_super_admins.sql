-- Closed business is confidential (owner, 2026-12-04): a closed business entry can be seen only by the member who gave
-- it, the member who received it, and the four Super Admins (profiles.is_owner). Other admins keep seeing open
-- referral slips, and everyone keeps seeing the group totals (dashboard, Leaderboard page, slides).
--
-- 1. referrals: other admins no longer read, edit or delete rows whose status is 'closed_deal'
--    (nor turn someone else's slip into closed business).
-- 2. Member Stats functions: per-member closed business counts and dollars come back empty for other admins.
-- 3. Change history and email logs: rows about referral slips (client names, values) are for Super Admins only.

-- 1 ------------------------------------------------------------------------------------------------------------
-- Plain auth.uid() (not "(select auth.uid())"): a sub-select here makes Postgres report a policy recursion through
-- profiles_past_member_party_read when a referral is inserted.
drop policy if exists referrals_read_party on public.referrals;
create policy referrals_read_party on public.referrals for select to authenticated
  using (
    from_id = auth.uid() or to_id = auth.uid()
    or (public.is_admin() and status <> 'closed_deal')
    or public.is_owner()
  );

drop policy if exists referrals_update_party on public.referrals;
create policy referrals_update_party on public.referrals for update to authenticated
  using (
    from_id = auth.uid() or to_id = auth.uid()
    or (public.is_admin() and status <> 'closed_deal')
    or public.is_owner()
  )
  with check (
    from_id = auth.uid() or to_id = auth.uid()
    or (public.is_admin() and status <> 'closed_deal')
    or public.is_owner()
  );

drop policy if exists referrals_delete on public.referrals;
create policy referrals_delete on public.referrals for delete to authenticated
  using (
    from_id = auth.uid()
    or (public.is_admin() and status <> 'closed_deal')
    or public.is_owner()
  );

-- 2 ------------------------------------------------------------------------------------------------------------
create or replace function public.admin_member_stats(p_from date default null, p_to date default null)
returns table (
  profile_id uuid, first_name text, last_name text, business_name text, one_on_ones bigint, referrals_given bigint,
  referrals_received bigint, closed_deals bigint, closed_deals_received bigint, visitors_brought bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_super boolean := public.is_owner();
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select c.profile_id, c.first_name, c.last_name, c.business_name, c.one_on_ones, c.referrals_given, c.referrals_received,
      case when v_super then c.closed_deals end,
      case when v_super then c.closed_deals_received end,
      c.visitors_brought
    from public.period_counts(p_from, p_to) c
    order by c.first_name, c.last_name;
end $$;
revoke execute on function public.admin_member_stats(date, date) from public, anon;
grant execute on function public.admin_member_stats(date, date) to authenticated;

create or replace function public.admin_member_amounts(p_from date default null, p_to date default null)
returns table (profile_id uuid, closed_amount_given numeric, closed_amount_received numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if not public.is_owner() then
    -- Other admins get the member list with no dollar figures.
    return query select p.id, null::numeric, null::numeric from public.profiles p where p.status = 'approved';
    return;
  end if;
  return query
    select p.id,
      (select coalesce(sum(r.amount), 0) from public.referrals r where r.from_id = p.id and r.status = 'closed_deal'
          and public.in_period(r.closed_at, p_from, p_to)),
      (select coalesce(sum(r.amount), 0) from public.referrals r where r.to_id = p.id and r.status = 'closed_deal'
          and public.in_period(r.closed_at, p_from, p_to))
    from public.profiles p where p.status = 'approved';
end $$;
revoke execute on function public.admin_member_amounts(date, date) from public, anon;
grant execute on function public.admin_member_amounts(date, date) to authenticated;

-- 3 ------------------------------------------------------------------------------------------------------------
drop policy if exists audit_admin_read on public.admin_audit_log;
create policy audit_admin_read on public.admin_audit_log for select to authenticated
  using (public.is_admin() and (table_name <> 'referrals' or public.is_owner()));

drop policy if exists email_log_admin_read on public.email_log;
create policy email_log_admin_read on public.email_log for select to authenticated
  using (public.is_admin() and (kind not in ('referral_received', 'referral_status') or public.is_owner()));
