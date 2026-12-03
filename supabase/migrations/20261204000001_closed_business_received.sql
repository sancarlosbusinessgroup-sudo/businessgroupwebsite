-- File a closed business from the receiving side (owner, 2026-12-04).
-- "File a closed business" always saved the signed-in member as the giver, so a member who received
-- business (e.g. Bayside Chiropractic thanking Viv for her annual plan) filed it backwards. This lets the
-- receiver file it: saved as a referral FROM the chosen member TO the caller, already "closed business".
-- Additive: a new function only; file_closed_business_on is unchanged.

create or replace function public.file_closed_business_received(
  p_from uuid,
  p_contact_name text,
  p_phone text,
  p_email text,
  p_amount numeric,
  p_notes text,
  p_closed_on date default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id uuid;
  v_name text := btrim(coalesce(p_contact_name, ''));
  v_when timestamptz := least(coalesce((p_closed_on::timestamp + interval '12 hours') at time zone 'America/Los_Angeles', now()), now());
begin
  if auth.uid() is null or not public.is_approved_member() then
    raise exception 'only approved members can file closed business' using errcode = '42501';
  end if;
  if p_from is null or p_from = auth.uid() then
    raise exception 'choose another member' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_from and p.status = 'approved') then
    raise exception 'choose an approved member' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'the name of the referral must be 2 to 120 characters' using errcode = '22023';
  end if;
  if p_amount is not null and p_amount < 0 then
    raise exception 'the value cannot be negative' using errcode = '22023';
  end if;
  insert into public.referrals (from_id, to_id, contact_name, prospect_phone, prospect_email, amount, notes, status, created_at, closed_at)
  values (
    p_from, auth.uid(), v_name,
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(lower(btrim(coalesce(p_email, ''))), ''),
    p_amount,
    nullif(btrim(coalesce(p_notes, '')), ''),
    'closed_deal',
    v_when,
    v_when
  )
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.file_closed_business_received(uuid, text, text, text, numeric, text, date) from public, anon;
grant execute on function public.file_closed_business_received(uuid, text, text, text, numeric, text, date) to authenticated;
