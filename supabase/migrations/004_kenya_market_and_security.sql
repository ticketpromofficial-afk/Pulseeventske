-- ==============================================================================
-- PULSE EVENTS KE: Promo Codes, Affiliate Attribution, Organizer Payouts & Hardening
-- Run in Supabase SQL Editor after 003_cms_admin_production.sql
-- ==============================================================================

-- 1. Promo / Discount Codes Table
create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  event_id uuid references events(id) on delete cascade,
  discount_type text not null check (discount_type in ('percent', 'fixed_kes')),
  discount_value integer not null check (discount_value > 0),
  min_amount_kes integer not null default 0 check (min_amount_kes >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_promo_codes_code on promo_codes(code);

-- 2. Extend Affiliate Links for Live Promoter Attribution
alter table affiliate_links
  add column if not exists promoter_name text,
  add column if not exists promoter_phone text,
  add column if not exists uses_count integer not null default 0,
  add column if not exists revenue_kes integer not null default 0,
  add column if not exists is_active boolean not null default true,
  add column if not exists created_at timestamptz default now();

-- 3. Extend Orders with Discount, Service Fee & Affiliate Tracking
alter table orders
  add column if not exists promo_code text,
  add column if not exists discount_kes integer not null default 0,
  add column if not exists service_fee_kes integer not null default 0,
  add column if not exists affiliate_code text;

-- 4. Organizer Payouts & Settlements Ledger
create table if not exists payouts (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid references profiles(id) on delete set null,
  event_id uuid references events(id) on delete cascade,
  gross_kes integer not null check (gross_kes >= 0),
  fee_kes integer not null default 0 check (fee_kes >= 0),
  net_kes integer not null check (net_kes >= 0),
  payout_phone text not null,
  mpesa_reference text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'paid')),
  notes text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payouts_event on payouts(event_id, status);

-- 5. Atomic Attribution Counter for Promo Codes & Affiliates
create or replace function increment_promo_and_affiliate(
  p_promo_code text default null,
  p_affiliate_code text default null,
  p_amount_kes int default 0
)
returns void
language plpgsql
security definer
as $$
begin
  if p_promo_code is not null and length(trim(p_promo_code)) > 0 then
    update promo_codes
    set used_count = used_count + 1
    where code = upper(trim(p_promo_code));
  end if;

  if p_affiliate_code is not null and length(trim(p_affiliate_code)) > 0 then
    update affiliate_links
    set uses_count = uses_count + 1,
        revenue_kes = revenue_kes + greatest(0, p_amount_kes)
    where code = upper(trim(p_affiliate_code));
  end if;
end;
$$;

-- 6. RLS Policies for Promo Codes & Payouts
alter table promo_codes enable row level security;
alter table payouts enable row level security;

drop policy if exists "Admins manage promo_codes" on promo_codes;
create policy "Admins manage promo_codes"
  on promo_codes for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Admins manage payouts" on payouts;
create policy "Admins manage payouts"
  on payouts for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Organizers view own payouts" on payouts;
create policy "Organizers view own payouts"
  on payouts for select
  using (auth.uid() = organizer_id);
