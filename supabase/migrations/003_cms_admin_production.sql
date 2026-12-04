-- ==============================================================================
-- PULSE EVENTS KE: Production CMS, Admin Control, RBAC, Promotions & Audit Schema
-- Run in Supabase SQL Editor after 002_production_schema.sql
-- ==============================================================================

-- 1. Extend Profiles Role Check to include gate_staff & active flag
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles
  add constraint profiles_role_check
  check (role in ('buyer', 'organizer', 'gate_staff', 'admin'));

alter table profiles
  add column if not exists email text,
  add column if not exists is_active boolean not null default true;

-- Auto-create profile row on auth.users signup
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    'buyer'
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- 2. Extend Events for Moderation, Media, Highlights & FAQs
alter table events drop constraint if exists events_status_check;
alter table events
  add constraint events_status_check
  check (status in ('draft', 'pending_review', 'published', 'cancelled'));

alter table events
  add column if not exists submitted_by_email text,
  add column if not exists rejection_reason text,
  add column if not exists highlights text[] default '{}',
  add column if not exists faqs jsonb not null default '[]'::jsonb,
  add column if not exists gate_instructions text,
  add column if not exists featured_override boolean not null default false;

-- 3. Extend Orders & Promotions for M-Pesa Verified Promotions & Buyer Metadata
alter table orders
  alter column tier_id drop not null;

alter table orders
  add column if not exists order_type text not null default 'ticket'
    check (order_type in ('ticket', 'promotion')),
  add column if not exists promotion_id uuid,
  add column if not exists buyer_name text,
  add column if not exists buyer_email text;

alter table promotions
  add column if not exists order_id uuid references orders(id) on delete set null,
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'active', 'expired', 'cancelled'));

-- 4. Site-Wide CMS Settings Table
create table if not exists site_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Seed default CMS keys if missing
insert into site_settings (key, value) values
  ('hero', '{
    "eyebrow": "Daytime Summits • Sunset Raves • Live Concerts • Festivals",
    "headlinePrefix": "Your next ",
    "headlineHighlight": "unforgettable experience",
    "headlineSuffix": " starts here.",
    "subtitle": "From daytime tech summits and cultural food festivals to electric concerts and sunset beach raves. Get tickets in seconds with M-Pesa. Organizers: sell out faster with built-in promotion.",
    "primaryCta": "Get tickets",
    "secondaryCta": "Post your event",
    "announcementActive": false,
    "announcementText": "Early-bird passes for Nairobi Festival are live — pay via M-Pesa.",
    "announcementHref": "#events",
    "takeoverEventId": ""
  }'::jsonb),
  ('about', '{
    "heading": "Built for Kenya''s event scene",
    "subtitle": "Pulse Events KE is a ticketing and event marketing platform. Fans find and book events in seconds, and organizers sell tickets and promote their events from one place.",
    "missionHeading": "Our Mission",
    "missionBody": "To become East Africa''s go-to platform for event discovery, ticketing, and marketing — empowering creators and connecting communities through unforgettable experiences.",
    "steps": [
      {"title": "1. Discover", "body": "Browse concerts, festivals, parties and conferences by category."},
      {"title": "2. Book", "body": "Pick your ticket and pay from your phone. Your ticket arrives by SMS and WhatsApp."},
      {"title": "3. Promote", "body": "Organizers boost their events, share on WhatsApp and reach more buyers."}
    ],
    "contactEmail": "hello@pulseevents.co.ke",
    "contactPhone": "+254 700 000 000",
    "location": "Nairobi, Kenya"
  }'::jsonb),
  ('footer', '{
    "brandName": "Pulse Events KE",
    "tagline": "Pulse Events KE is a ticketing and event marketing platform. We help Kenyan organizers sell tickets, promote their events and reach more fans, and we help fans find and book the best events in one place.",
    "copyright": "© 2026 Pulse Events KE. Nairobi, Kenya.",
    "socials": [
      {"label": "X", "url": "https://x.com"},
      {"label": "IG", "url": "https://instagram.com"},
      {"label": "TK", "url": "https://tiktok.com"}
    ]
  }'::jsonb),
  ('promo_packages', '[
    {"id": "boost", "name": "Boost", "level": 1, "price_kes": 2000, "duration_days": 7, "active": true, "features": ["Top of its category for 7 days", "Boosted badge", "WhatsApp broadcast to fans"]},
    {"id": "spotlight", "name": "Spotlight", "level": 2, "price_kes": 5000, "duration_days": 14, "active": true, "features": ["Everything in Boost", "Featured on the home page", "Social media ad campaign"]},
    {"id": "takeover", "name": "Takeover", "level": 3, "price_kes": 15000, "duration_days": 30, "active": true, "features": ["Everything in Spotlight", "Your event drives the 3D homepage", "Influencer push and email blast"]}
  ]'::jsonb),
  ('faqs', '[
    {"question": "How do I receive my ticket?", "answer": "Instantly by SMS and WhatsApp right after your M-Pesa payment is confirmed, with a scannable QR gate pass."},
    {"question": "Can I transfer or share my ticket?", "answer": "Yes, you can share your digital pass link via WhatsApp or SMS. Each code admits one entry at the gate."},
    {"question": "What if the event is rescheduled or cancelled?", "answer": "Your ticket remains valid for the new date, or you can request a refund through our organizer support team."}
  ]'::jsonb),
  ('platform', '{
    "autoPublishSubmissions": false,
    "maintenanceMode": false,
    "allowDemoCheckout": true,
    "serviceFeePct": 0
  }'::jsonb)
on conflict (key) do nothing;

-- 5. Audit Logs & Gate Ticket Scans Tables
create table if not exists audit_logs (
  id bigserial primary key,
  actor_id uuid references profiles(id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);

create table if not exists ticket_scans (
  id bigserial primary key,
  ticket_id uuid references tickets(id) on delete cascade,
  event_id uuid references events(id) on delete cascade,
  scanned_by uuid references profiles(id) on delete set null,
  gate_name text not null default 'Main Gate',
  result text not null check (result in ('valid', 'already_used', 'void', 'invalid')),
  offline_synced boolean not null default false,
  scanned_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on audit_logs(created_at desc);
create index if not exists idx_ticket_scans_event on ticket_scans(event_id, scanned_at desc);
create index if not exists idx_events_featured on events(featured_override, promo_level desc);

-- 6. Atomic Stored Procedure Updates

-- Rollback reserved seats when STK push fails prior to order creation
create or replace function release_tier_reservation(
  p_tier_id uuid,
  p_quantity int
)
returns void
language plpgsql
security definer
as $$
begin
  update ticket_tiers
  set reserved = greatest(0, reserved - greatest(0, p_quantity))
  where id = p_tier_id;
end;
$$;

-- Updated confirm_reservation supporting both ticket orders & promotion orders
create or replace function confirm_reservation(
  p_checkout_request_id text,
  p_receipt_number text,
  p_paid_amount int
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
  v_promo promotions%rowtype;
  v_level smallint := 1;
  v_days int := 7;
begin
  select * into v_order
  from orders
  where checkout_request_id = p_checkout_request_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Order not found');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object(
      'success', true,
      'order_id', v_order.id,
      'order_type', v_order.order_type,
      'already_paid', true
    );
  end if;

  if v_order.amount_kes <> p_paid_amount then
    return jsonb_build_object('success', false, 'error', 'Amount mismatch');
  end if;

  update orders
  set status = 'paid',
      mpesa_receipt = p_receipt_number
  where id = v_order.id;

  if v_order.order_type = 'promotion' and v_order.promotion_id is not null then
    select * into v_promo from promotions where id = v_order.promotion_id for update;
    if found then
      v_level := case v_promo.package
        when 'takeover' then 3
        when 'spotlight' then 2
        else 1
      end;
      v_days := case v_promo.package
        when 'takeover' then 30
        when 'spotlight' then 14
        else 7
      end;

      update promotions
      set paid = true,
          status = 'active',
          mpesa_receipt = p_receipt_number,
          starts_at = now(),
          ends_at = now() + make_interval(days => v_days)
      where id = v_promo.id;

      update events
      set promo_level = greatest(promo_level, v_level),
          promo_until = greatest(coalesce(promo_until, now()), now() + make_interval(days => v_days))
      where id = v_promo.event_id;
    end if;
  elsif v_order.tier_id is not null then
    update ticket_tiers
    set reserved = greatest(0, reserved - v_order.quantity),
        sold = sold + v_order.quantity
    where id = v_order.tier_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'order_type', v_order.order_type,
    'promotion_id', v_order.promotion_id,
    'event_id', v_order.event_id,
    'tier_id', v_order.tier_id,
    'quantity', v_order.quantity,
    'phone', v_order.phone
  );
end;
$$;

-- Updated expire_stale_orders skipping promotion orders without tier_id cleanly
create or replace function expire_stale_orders()
returns int
language plpgsql
security definer
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select id, tier_id, quantity, order_type
    from orders
    where status = 'pending' and expires_at < now()
    for update
  loop
    update orders set status = 'expired' where id = r.id;
    if r.order_type = 'ticket' and r.tier_id is not null then
      update ticket_tiers
      set reserved = greatest(0, reserved - r.quantity)
      where id = r.tier_id;
    end if;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Atomic Gate Check-In Stored Procedure (prevents simultaneous double-scan race conditions)
create or replace function check_in_ticket(
  p_code text,
  p_scanned_by uuid default null,
  p_gate_name text default 'Main Gate',
  p_offline_synced boolean default false
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ticket tickets%rowtype;
  v_event_title text;
  v_tier_name text;
begin
  select * into v_ticket
  from tickets
  where code = upper(trim(p_code))
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Ticket not found in system records.');
  end if;

  select title into v_event_title from events where id = v_ticket.event_id;
  select name into v_tier_name from ticket_tiers where id = v_ticket.tier_id;

  if v_ticket.status = 'used' then
    insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
    values (v_ticket.id, v_ticket.event_id, p_scanned_by, coalesce(p_gate_name, 'Main Gate'), 'already_used', p_offline_synced);

    return jsonb_build_object(
      'valid', false,
      'alreadyUsed', true,
      'usedAt', v_ticket.used_at,
      'reason', format('Ticket has already been checked in at %s', v_ticket.used_at),
      'ticket', jsonb_build_object(
        'code', v_ticket.code,
        'eventId', v_ticket.event_id,
        'eventTitle', v_event_title,
        'tierId', v_ticket.tier_id,
        'tierName', v_tier_name,
        'phone', v_ticket.phone
      )
    );
  end if;

  if v_ticket.status = 'void' then
    insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
    values (v_ticket.id, v_ticket.event_id, p_scanned_by, coalesce(p_gate_name, 'Main Gate'), 'void', p_offline_synced);

    return jsonb_build_object('valid', false, 'reason', 'Ticket has been cancelled or voided.');
  end if;

  update tickets
  set status = 'used',
      used_at = now()
  where id = v_ticket.id;

  insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
  values (v_ticket.id, v_ticket.event_id, p_scanned_by, coalesce(p_gate_name, 'Main Gate'), 'valid', p_offline_synced);

  return jsonb_build_object(
    'valid', true,
    'message', 'Ticket verified and checked in successfully.',
    'ticket', jsonb_build_object(
      'code', v_ticket.code,
      'phone', v_ticket.phone,
      'eventId', v_ticket.event_id,
      'eventTitle', v_event_title,
      'tierId', v_ticket.tier_id,
      'tierName', coalesce(v_tier_name, 'General Admission')
    )
  );
end;
$$;

-- 7. Helper Function & Row Level Security Policies
create or replace function is_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role = 'admin' and is_active = true
  );
$$;

alter table site_settings enable row level security;
alter table audit_logs enable row level security;
alter table ticket_scans enable row level security;

drop policy if exists "Public can read site_settings" on site_settings;
create policy "Public can read site_settings"
  on site_settings for select
  using (true);

drop policy if exists "Admins can manage site_settings" on site_settings;
create policy "Admins can manage site_settings"
  on site_settings for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Admins can manage events" on events;
create policy "Admins can manage events"
  on events for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Admins can manage ticket_tiers" on ticket_tiers;
create policy "Admins can manage ticket_tiers"
  on ticket_tiers for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Admins can view audit_logs" on audit_logs;
create policy "Admins can view audit_logs"
  on audit_logs for select
  using (is_admin());

drop policy if exists "Admins and staff can view ticket_scans" on ticket_scans;
create policy "Admins and staff can view ticket_scans"
  on ticket_scans for select
  using (
    exists (
      select 1 from profiles
      where id = auth.uid() and role in ('admin', 'organizer', 'gate_staff')
    )
  );

-- 8. Storage Bucket for Event Posters
insert into storage.buckets (id, name, public)
values ('event-posters', 'event-posters', true)
on conflict (id) do nothing;

drop policy if exists "Public read event posters" on storage.objects;
create policy "Public read event posters"
  on storage.objects for select
  using (bucket_id = 'event-posters');

drop policy if exists "Admins upload event posters" on storage.objects;
create policy "Admins upload event posters"
  on storage.objects for insert
  with check (bucket_id = 'event-posters' and is_admin());
