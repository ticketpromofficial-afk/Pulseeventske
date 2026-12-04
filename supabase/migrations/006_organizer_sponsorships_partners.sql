-- ==============================================================================
-- TICKET PROMO: Organizer Onboarding, Sponsorship Applications & Partner Config
-- Run in Supabase SQL Editor after 005_waitlist_and_transfers.sql
-- ==============================================================================

-- 1. Extend Profiles with organization_name & smart role mapping for organizer signup
alter table profiles
  add column if not exists organization_name text;

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
as $$
declare
  v_requested_type text;
  v_role text;
begin
  v_requested_type := coalesce(new.raw_user_meta_data->>'account_type', 'buyer');
  if v_requested_type = 'organizer' then
    v_role := 'organizer';
  else
    v_role := 'buyer';
  end if;

  insert into public.profiles (id, full_name, email, phone, organization_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    nullif(new.raw_user_meta_data->>'phone', ''),
    nullif(new.raw_user_meta_data->>'organization_name', ''),
    v_role
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        organization_name = coalesce(public.profiles.organization_name, excluded.organization_name);
  return new;
end;
$$;

-- 2. Sponsorship Applications Table
create table if not exists sponsorship_applications (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid references profiles(id) on delete set null,
  event_id uuid references events(id) on delete set null,
  event_title text not null check (char_length(event_title) <= 120),
  category text not null,
  county text not null default 'Nairobi',
  venue text not null,
  event_date date,
  expected_attendance integer not null check (expected_attendance > 0),
  target_amount_kes integer not null check (target_amount_kes >= 0),
  preferred_categories text[] not null default '{}',
  contact_name text not null,
  contact_phone text not null,
  contact_email text not null,
  pitch text not null,
  deck_url text,
  status text not null default 'pending'
    check (status in ('pending', 'under_review', 'matched', 'approved', 'declined')),
  matched_sponsor text,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sponsorships_status on sponsorship_applications(status);
create index if not exists idx_sponsorships_organizer on sponsorship_applications(organizer_id);

alter table sponsorship_applications enable row level security;

drop policy if exists "Organizers view own sponsorship applications" on sponsorship_applications;
create policy "Organizers view own sponsorship applications"
  on sponsorship_applications for select
  using (auth.uid() = organizer_id or is_admin());

drop policy if exists "Admins manage sponsorship applications" on sponsorship_applications;
create policy "Admins manage sponsorship applications"
  on sponsorship_applications for all
  using (is_admin())
  with check (is_admin());
