-- Past members (owner, 2026-12-04): people who left the group but still gave members business this year.
-- They get a profile so their referral slips can be recorded, but they are not members:
--   * always status 'inactive' (so never in the directory, never on member lists, can't use the site);
--   * listed for admins under Admin → Members → "Past members";
--   * the member on the other side of one of their slips can read their name (so the slip doesn't say "Former member").
-- Additive only: one column, one check, one read policy, and the profile guard now also protects the new column.

alter table public.profiles add column if not exists is_past_member boolean not null default false;
comment on column public.profiles.is_past_member is
  'Past member: kept only so their referral slips can be recorded. Always inactive, never in the directory. Set by admins.';

alter table public.profiles drop constraint if exists profiles_past_member_inactive;
alter table public.profiles add constraint profiles_past_member_inactive check (not is_past_member or status = 'inactive');

create index if not exists profiles_past_member_idx on public.profiles (is_past_member) where is_past_member;

-- A member can read a past member's profile only when the two share a referral slip.
drop policy if exists profiles_past_member_party_read on public.profiles;
create policy profiles_past_member_party_read on public.profiles for select to authenticated
  using (
    is_past_member
    and public.is_approved_member()
    and exists (
      select 1 from public.referrals r
       where (r.from_id = profiles.id and r.to_id = (select auth.uid()))
          or (r.to_id = profiles.id and r.from_id = (select auth.uid()))
    )
  );

-- Same guard as 20261028000001_admin_full_edit.sql, plus is_past_member among the fields members can't change.
create or replace function public.guard_profile_columns()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new; -- service role / internal
  end if;
  if new.is_owner is distinct from old.is_owner then
    raise exception 'owners are set by the site operator' using errcode = '42501';
  end if;
  if new.role is distinct from old.role then
    if not public.is_owner() then
      raise exception 'only owners can add or remove admins' using errcode = '42501';
    end if;
    if old.id = auth.uid() then
      raise exception 'you cannot change your own admin role' using errcode = '42501';
    end if;
    if old.is_owner and new.role <> 'admin' then
      raise exception 'owners stay admins' using errcode = '42501';
    end if;
  end if;
  if public.is_admin() then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.referral_code is distinct from old.referral_code
     or new.referred_by is distinct from old.referred_by
     or new.approved_at is distinct from old.approved_at
     or new.member_since is distinct from old.member_since
     or new.slug is distinct from old.slug
     or new.guest_meetings_attended is distinct from old.guest_meetings_attended
     or new.is_past_member is distinct from old.is_past_member then
    raise exception 'not allowed to change membership fields' using errcode = '42501';
  end if;
  return new;
end $$;
