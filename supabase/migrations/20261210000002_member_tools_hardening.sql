-- Member tools hardening (2026-12-10), from Supabase's security checker after 20261210000001 went live.
-- Supabase gives new functions to the anon role by default, so `revoke ... from public` was not enough for the
-- members-only functions. They already refused visitors inside; now visitors cannot call them at all.
-- The page guard trigger also gets a fixed search_path.
revoke execute on function public.admin_set_member_page_off(uuid, boolean) from anon;
revoke execute on function public.use_member_ai(integer) from anon;
revoke execute on function public.owns_debt(uuid) from anon;
alter function public.member_pages_guard() set search_path = public;
