-- Application forms that came back on paper or by email (owner, 2026-12-05: Erin Realon and Ari Nazar sent theirs as
-- PDFs). The answers are kept with the guest until they have a website account; when the Final Vote approves them, the
-- site creates the account and the sign-up trigger copies the answers into member_applications.
-- Additive only: one new table with its indexes, trigger and policy. Nothing is dropped or rewritten.

create table if not exists public.guest_applications (
  guest_id uuid primary key references public.guest_requests (id) on delete cascade,
  applied_on date not null default current_date,
  business_phone text check (char_length(business_phone) <= 25),
  business_address text check (char_length(business_address) <= 200),
  website text check (char_length(website) <= 300),
  years_in_business text not null check (char_length(years_in_business) between 1 and 200),
  product_service text not null check (char_length(product_service) between 1 and 1000),
  credentials text check (char_length(credentials) <= 1000),
  networking_groups text check (char_length(networking_groups) <= 500),
  "references" jsonb not null default '[]'::jsonb
    check (jsonb_typeof("references") = 'array' and jsonb_array_length("references") <= 2),
  signature_name text not null check (char_length(signature_name) between 2 and 120),
  signed_on date,
  source text not null default 'paper' check (source in ('paper', 'email')),
  received_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.guest_applications is 'Member application forms that came back on paper or as a PDF, kept with the guest until the Final Vote approves them (owner, 2026-12-05).';
comment on column public.guest_applications.applied_on is 'The application date written on the form.';
comment on column public.guest_applications.signed_on is 'The date next to the signature.';

create index if not exists guest_applications_received_by_idx on public.guest_applications (received_by);

create trigger guest_applications_touch before update on public.guest_applications
  for each row execute function public.touch_updated_at();

alter table public.guest_applications enable row level security;

-- Management (admins) only, like the rest of the guest steps.
create policy guest_applications_admin on public.guest_applications for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.guest_applications from anon;
grant select, insert, update, delete on public.guest_applications to authenticated;
