-- Member tools (owner, 2026-12-10): the members-only Tools tab.
-- Additive only: five new tables and four functions. No existing table or row is changed.
--
--   member_tool_settings  a member's saved choices for the email signature maker and the business card designer
--   member_pages          a member's public pages: the link page / digital card ('links') and the Google review page ('review'),
--                         saved to their profile and editable (owner: "saved to their profile and editable")
--   ai_usage              how many AI requests each member (or each review page) used today, for the daily caps
--   member_debts          the past-due recovery kit: money a member's client owes them
--   member_debt_steps     each reminder, offer or letter the member sent for a debt, with its date
--
-- Privacy: settings, debts and AI usage are private to the member who owns them. Admins cannot read them.
-- Public pages are readable by anyone only while switched on and while their owner is an approved, current member.

-- ---------------------------------------------------------------------------------------------------------------
-- Saved tool choices
create table if not exists public.member_tool_settings (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  tool text not null check (tool in ('signature', 'card')),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 16000),
  updated_at timestamptz not null default now(),
  primary key (profile_id, tool)
);
comment on table public.member_tool_settings is 'Saved choices for the email signature maker and business card designer (owner, 2026-12-10). Own rows only.';

alter table public.member_tool_settings enable row level security;
drop policy if exists tool_settings_own on public.member_tool_settings;
create policy tool_settings_own on public.member_tool_settings for all to authenticated
  using (profile_id = (select auth.uid()) and public.is_approved_member())
  with check (profile_id = (select auth.uid()) and public.is_approved_member());
revoke all on public.member_tool_settings from anon;
grant select, insert, update, delete on public.member_tool_settings to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Public member pages: link page / digital card, and Google review page
create table if not exists public.member_pages (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('links', 'review')),
  -- The page address. Set once from the member's profile address so printed QR codes keep working.
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  active boolean not null default true,
  -- Shown on the member's public profile as a button ("My links" / "Leave a review").
  show_on_profile boolean not null default true,
  -- Switched off by an admin (for example after a report). The member cannot switch it back on; an admin can.
  admin_off boolean not null default false,
  business_name text not null check (char_length(btrim(business_name)) between 1 and 120),
  headline text check (headline is null or char_length(headline) <= 160),
  theme text not null default 'teal' check (theme in ('teal', 'navy', 'charcoal', 'forest', 'plum', 'sunset')),
  -- Link page buttons: [{ "id": "...", "kind": "website|call|text|email|book|review|pay|contact|social|video|other", "label": "...", "url": "..." }]
  buttons jsonb not null default '[]'::jsonb check (jsonb_typeof(buttons) = 'array' and jsonb_array_length(buttons) <= 20 and pg_column_size(buttons) <= 16000),
  -- Review page: the member's Google review link. Only Google review links are accepted (checked here and in the app).
  google_review_url text check (
    google_review_url is null or (
      char_length(google_review_url) <= 500 and
      google_review_url ~* '^https://(g\.page/r/[A-Za-z0-9_-]+(/review)?/?|search\.google\.com/local/writereview\?placeid=[A-Za-z0-9_-]+|www\.google\.com/maps/place/[^ ]+|maps\.app\.goo\.gl/[A-Za-z0-9]+|g\.co/kgs/[A-Za-z0-9]+)$'
    )
  ),
  visits integer not null default 0 check (visits >= 0),
  -- Taps per button id (link page) or on the Google button (review page, key "google").
  taps jsonb not null default '{}'::jsonb check (jsonb_typeof(taps) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, kind),
  unique (kind, slug),
  check (kind <> 'review' or google_review_url is not null)
);
comment on table public.member_pages is
  'Members'' public pages (owner, 2026-12-10): link page / digital card at /l/<slug>, Google review page at /r/<slug>. Saved to the profile, editable by the member, switch-off by admins.';
create index if not exists member_pages_profile_idx on public.member_pages (profile_id);

-- True when a page's owner is an approved, current member (a past member's pages switch off by themselves).
create or replace function public.member_page_owner_ok(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = p_profile and p.status = 'approved' and not coalesce(p.is_past_member, false));
$$;
revoke all on function public.member_page_owner_ok(uuid) from public;
grant execute on function public.member_page_owner_ok(uuid) to anon, authenticated;

alter table public.member_pages enable row level security;
-- Anyone may read a page that is on (including signed-in members).
drop policy if exists member_pages_public_read on public.member_pages;
create policy member_pages_public_read on public.member_pages for select to anon, authenticated
  using (active and not admin_off and public.member_page_owner_ok(profile_id));
-- The owner reads, adds, edits and deletes their own pages (but cannot clear an admin switch-off or set the counters).
drop policy if exists member_pages_own_read on public.member_pages;
create policy member_pages_own_read on public.member_pages for select to authenticated
  using (profile_id = (select auth.uid()));
drop policy if exists member_pages_own_insert on public.member_pages;
create policy member_pages_own_insert on public.member_pages for insert to authenticated
  with check (
    profile_id = (select auth.uid()) and public.is_approved_member() and not admin_off and visits = 0 and taps = '{}'::jsonb
    -- The address is the member's own profile address, so nobody can take another member's.
    and slug = (select p.slug from public.profiles p where p.id = (select auth.uid()))
  );
drop policy if exists member_pages_own_update on public.member_pages;
create policy member_pages_own_update on public.member_pages for update to authenticated
  using (profile_id = (select auth.uid()) and public.is_approved_member())
  with check (profile_id = (select auth.uid()) and public.is_approved_member());
drop policy if exists member_pages_own_delete on public.member_pages;
create policy member_pages_own_delete on public.member_pages for delete to authenticated
  using (profile_id = (select auth.uid()));
-- Admins see every page (to switch one off); they change only the switch, through admin_set_member_page_off().
drop policy if exists member_pages_admin_read on public.member_pages;
create policy member_pages_admin_read on public.member_pages for select to authenticated
  using (public.is_admin());

-- Members cannot change the counters, the address or an admin switch-off; the address stays put so QR codes keep working.
create or replace function public.member_pages_guard()
returns trigger language plpgsql as $$
begin
  -- Only the website's own roles (members and visitors) are limited; the database owner and service jobs are not.
  if current_setting('app.member_pages_internal', true) = 'on' or current_user not in ('authenticated', 'anon') then
    new.updated_at := now();
    return new;
  end if;
  new.visits := old.visits;
  new.taps := old.taps;
  new.admin_off := old.admin_off;
  new.slug := old.slug;
  new.kind := old.kind;
  new.profile_id := old.profile_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists member_pages_guard on public.member_pages;
create trigger member_pages_guard before update on public.member_pages for each row execute function public.member_pages_guard();

-- Admin switch: on or off for any page. Members' content is never changed by admins.
create or replace function public.admin_set_member_page_off(p_page uuid, p_off boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform set_config('app.member_pages_internal', 'on', true);
  update public.member_pages set admin_off = p_off where id = p_page;
  perform set_config('app.member_pages_internal', 'off', true);
end;
$$;
revoke all on function public.admin_set_member_page_off(uuid, boolean) from public;
grant execute on function public.admin_set_member_page_off(uuid, boolean) to authenticated;

-- Counts a visit (p_tap null) or a tap on one button. Numbers only: nothing about the visitor is stored.
create or replace function public.record_member_page_hit(p_kind text, p_slug text, p_tap text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_tap is not null and (char_length(p_tap) > 40 or p_tap !~ '^[a-z0-9-]+$') then return; end if;
  perform set_config('app.member_pages_internal', 'on', true);
  if p_tap is null then
    update public.member_pages set visits = least(visits + 1, 2000000000)
      where kind = p_kind and slug = p_slug and active and not admin_off and public.member_page_owner_ok(profile_id);
  else
    update public.member_pages
      set taps = jsonb_set(taps, array[p_tap], to_jsonb(least(coalesce((taps ->> p_tap)::int, 0) + 1, 2000000000)))
      where kind = p_kind and slug = p_slug and active and not admin_off and public.member_page_owner_ok(profile_id)
        and (p_tap = 'google' or p_tap = 'contact' or exists (select 1 from jsonb_array_elements(buttons) b where b ->> 'id' = p_tap));
  end if;
  perform set_config('app.member_pages_internal', 'off', true);
end;
$$;
revoke all on function public.record_member_page_hit(text, text, text) from public;
grant execute on function public.record_member_page_hit(text, text, text) to anon, authenticated;

revoke all on public.member_pages from anon;
grant select on public.member_pages to anon;
grant select, insert, update, delete on public.member_pages to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- AI usage: daily caps that keep everyone inside the free AI allowance
create table if not exists public.ai_usage (
  day date not null default (now() at time zone 'America/Los_Angeles')::date,
  -- 'member:<profile id>', 'review-page:<page id>' or 'review-visitor:<page id>:<hashed visitor>'
  bucket text not null check (char_length(bucket) <= 200),
  used integer not null default 0 check (used >= 0),
  primary key (day, bucket)
);
comment on table public.ai_usage is 'AI requests used per day (owner, 2026-12-10). Counts only; no text is stored. Rows older than 30 days can be deleted.';
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Uses one AI request for the signed-in member if they are under today's limit. Returns how many are left (-1 = refused).
create or replace function public.use_member_ai(p_limit integer default 10)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
  v_bucket text := 'member:' || auth.uid()::text;
  v_used integer;
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 10);
begin
  if auth.uid() is null or not public.is_approved_member() then return -1; end if;
  insert into public.ai_usage (day, bucket, used) values (v_day, v_bucket, 1)
    on conflict (day, bucket) do update set used = ai_usage.used + 1 where ai_usage.used < v_limit
    returning used into v_used;
  if v_used is null then return -1; end if;
  return v_limit - v_used;
end;
$$;
revoke all on function public.use_member_ai(integer) from public;
grant execute on function public.use_member_ai(integer) to authenticated;

-- Uses one AI request for a visitor on a review page: at most 5 a day per visitor and 40 a day per page.
-- p_visitor is a hash made by the server (never the raw address).
create or replace function public.use_review_ai(p_slug text, p_visitor text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
  v_page uuid;
  v_used integer;
begin
  if p_visitor is null or p_visitor !~ '^[a-f0-9]{16,64}$' then return false; end if;
  select id into v_page from public.member_pages
    where kind = 'review' and slug = p_slug and active and not admin_off and public.member_page_owner_ok(profile_id);
  if v_page is null then return false; end if;
  insert into public.ai_usage (day, bucket, used) values (v_day, 'review-page:' || v_page, 1)
    on conflict (day, bucket) do update set used = ai_usage.used + 1 where ai_usage.used < 40
    returning used into v_used;
  if v_used is null then return false; end if;
  v_used := null;
  insert into public.ai_usage (day, bucket, used) values (v_day, 'review-visitor:' || v_page || ':' || p_visitor, 1)
    on conflict (day, bucket) do update set used = ai_usage.used + 1 where ai_usage.used < 5
    returning used into v_used;
  if v_used is null then
    update public.ai_usage set used = greatest(used - 1, 0) where day = v_day and bucket = 'review-page:' || v_page;
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.use_review_ai(text, text) from public;
grant execute on function public.use_review_ai(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Past-due recovery kit
create table if not exists public.member_debts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_name text not null check (char_length(btrim(client_name)) between 1 and 120),
  client_email text check (client_email is null or (char_length(client_email) <= 200 and client_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  client_phone text check (client_phone is null or char_length(client_phone) <= 30),
  client_address text check (client_address is null or char_length(client_address) <= 300),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  paid_cents integer not null default 0 check (paid_cents >= 0),
  invoice_number text check (invoice_number is null or char_length(invoice_number) <= 60),
  invoice_date date,
  due_date date not null,
  agreement text not null default 'written' check (agreement in ('written', 'oral')),
  status text not null default 'open' check (status in ('open', 'plan', 'paid', 'disputed', 'closed')),
  -- Payment plan: { "instalments": [{ "due": "YYYY-MM-DD", "cents": 12345, "paid": false }], "accepted_on": "YYYY-MM-DD" | null }
  plan jsonb check (plan is null or (jsonb_typeof(plan) = 'object' and pg_column_size(plan) <= 8000)),
  pay_instructions text check (pay_instructions is null or char_length(pay_instructions) <= 600),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_cents <= amount_cents)
);
comment on table public.member_debts is 'Past-due recovery kit (owner, 2026-12-10): money a member''s client owes them. Private to the member; admins cannot read it.';
create index if not exists member_debts_profile_idx on public.member_debts (profile_id, status);

create table if not exists public.member_debt_steps (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.member_debts (id) on delete cascade,
  step text not null check (step in ('friendly', 'firm', 'plan_offer', 'plan_accepted', 'final_demand', 'payment', 'client_reply', 'dispute', 'note')),
  done_on date not null default (now() at time zone 'America/Los_Angeles')::date,
  channel text check (channel is null or channel in ('email', 'text', 'post', 'phone', 'in_person', 'other')),
  cents integer check (cents is null or cents between 1 and 100000000),
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
comment on table public.member_debt_steps is 'Dated record of each step a member took on a past-due debt (owner, 2026-12-10). Used for the evidence pack.';
create index if not exists member_debt_steps_debt_idx on public.member_debt_steps (debt_id, done_on);

create or replace function public.owns_debt(p_debt uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.member_debts d where d.id = p_debt and d.profile_id = auth.uid());
$$;
revoke all on function public.owns_debt(uuid) from public;
grant execute on function public.owns_debt(uuid) to authenticated;

alter table public.member_debts enable row level security;
alter table public.member_debt_steps enable row level security;
drop policy if exists member_debts_own on public.member_debts;
create policy member_debts_own on public.member_debts for all to authenticated
  using (profile_id = (select auth.uid()) and public.is_approved_member())
  with check (profile_id = (select auth.uid()) and public.is_approved_member());
drop policy if exists member_debt_steps_own on public.member_debt_steps;
create policy member_debt_steps_own on public.member_debt_steps for all to authenticated
  using (public.owns_debt(debt_id) and public.is_approved_member())
  with check (public.owns_debt(debt_id) and public.is_approved_member());
revoke all on public.member_debts, public.member_debt_steps from anon;
grant select, insert, update, delete on public.member_debts, public.member_debt_steps to authenticated;
