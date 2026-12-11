-- Owner, 2026-12-11: remove the member tools from the website completely. Drops everything that
-- 20261210000001_member_tools.sql and 20261210000002_member_tools_hardening.sql created. Nothing else is touched.

drop table if exists public.member_debt_steps cascade;
drop table if exists public.member_debts cascade;
drop table if exists public.member_pages cascade;
drop table if exists public.member_tool_settings cascade;
drop table if exists public.ai_usage cascade;

drop function if exists public.owns_debt(uuid);
drop function if exists public.use_review_ai(text, text);
drop function if exists public.use_member_ai(integer);
drop function if exists public.record_member_page_hit(text, text, text);
drop function if exists public.admin_set_member_page_off(uuid, boolean);
drop function if exists public.member_pages_guard();
drop function if exists public.member_page_owner_ok(uuid);
