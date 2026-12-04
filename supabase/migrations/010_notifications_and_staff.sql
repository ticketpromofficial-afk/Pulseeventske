-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 4 & 5 Notification Logs, Multi-Day Check-In & Conflict Sync
-- Run in Supabase SQL Editor after 009_payment_hardening.sql
-- ==============================================================================

-- 1. Persistent Notification Delivery & Retry Queue Table
create table if not exists notification_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  ticket_id uuid references tickets(id) on delete set null,
  channel text not null check (channel in ('sms', 'email')),
  recipient text not null,
  subject text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text,
  provider_message_id text,
  next_retry_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notification_logs_retry
  on notification_logs(status, next_retry_at)
  where status = 'failed';
create index if not exists idx_notification_logs_order
  on notification_logs(order_id);

alter table notification_logs enable row level security;

drop policy if exists "Admins manage notification_logs" on notification_logs;
create policy "Admins manage notification_logs"
  on notification_logs for all
  using (is_admin())
  with check (is_admin());

-- 2. Extend ticket_scans.result to explicitly record offline_conflict
alter table ticket_scans drop constraint if exists ticket_scans_result_check;
alter table ticket_scans
  add constraint ticket_scans_result_check
  check (result in ('valid', 'already_used', 'void', 'invalid', 'offline_conflict'));

-- 3. Upgraded Atomic Gate Check-In RPC:
--    - Enforces expected event scope when provided
--    - Supports multi-day / multi-scan passes (scans_used < max_scans)
--    - Records offline_conflict cleanly when offline sync collides with prior online admission
create or replace function check_in_ticket(
  p_code text,
  p_scanned_by uuid default null,
  p_gate_name text default 'Main Gate',
  p_offline_synced boolean default false,
  p_expected_event_id uuid default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ticket tickets%rowtype;
  v_event_title text;
  v_tier_name text;
  v_next_scans int;
  v_max_scans int;
  v_next_status ticket_status;
begin
  select * into v_ticket
  from tickets
  where code = upper(trim(p_code))
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Ticket not found in system records.');
  end if;

  if p_expected_event_id is not null and v_ticket.event_id <> p_expected_event_id then
    return jsonb_build_object(
      'valid', false,
      'wrongEvent', true,
      'reason', 'Wrong event: this ticket belongs to a different event.'
    );
  end if;

  select title into v_event_title from events where id = v_ticket.event_id;
  select name into v_tier_name from ticket_tiers where id = v_ticket.tier_id;

  if v_ticket.status = 'void' then
    insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
    values (v_ticket.id, v_ticket.event_id, p_scanned_by, coalesce(p_gate_name, 'Main Gate'), 'void', p_offline_synced);

    return jsonb_build_object('valid', false, 'reason', 'Ticket has been cancelled or voided.');
  end if;

  v_max_scans := greatest(1, coalesce(v_ticket.max_scans, 1));
  if v_ticket.status = 'used' or coalesce(v_ticket.scans_used, 0) >= v_max_scans then
    insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
    values (
      v_ticket.id,
      v_ticket.event_id,
      p_scanned_by,
      coalesce(p_gate_name, 'Main Gate'),
      case when p_offline_synced then 'offline_conflict' else 'already_used' end,
      p_offline_synced
    );

    return jsonb_build_object(
      'valid', false,
      'alreadyUsed', true,
      'conflict', p_offline_synced,
      'usedAt', v_ticket.used_at,
      'reason', format('Ticket has already been checked in at %s', v_ticket.used_at),
      'ticket', jsonb_build_object(
        'code', v_ticket.code,
        'eventId', v_ticket.event_id,
        'eventTitle', v_event_title,
        'tierId', v_ticket.tier_id,
        'tierName', v_tier_name,
        'phone', v_ticket.phone,
        'scansUsed', coalesce(v_ticket.scans_used, 1),
        'maxScans', v_max_scans
      )
    );
  end if;

  v_next_scans := coalesce(v_ticket.scans_used, 0) + 1;
  v_next_status := case when v_next_scans >= v_max_scans then 'used'::ticket_status else 'valid'::ticket_status end;

  update tickets
  set scans_used = v_next_scans,
      status = v_next_status,
      used_at = now()
  where id = v_ticket.id;

  insert into ticket_scans (ticket_id, event_id, scanned_by, gate_name, result, offline_synced)
  values (v_ticket.id, v_ticket.event_id, p_scanned_by, coalesce(p_gate_name, 'Main Gate'), 'valid', p_offline_synced);

  return jsonb_build_object(
    'valid', true,
    'message', case
      when v_max_scans > 1 then format('Entry %s of %s granted.', v_next_scans, v_max_scans)
      else 'Ticket verified and checked in successfully.'
    end,
    'ticket', jsonb_build_object(
      'code', v_ticket.code,
      'phone', v_ticket.phone,
      'eventId', v_ticket.event_id,
      'eventTitle', v_event_title,
      'tierId', v_ticket.tier_id,
      'tierName', coalesce(v_tier_name, 'General Admission'),
      'scansUsed', v_next_scans,
      'maxScans', v_max_scans,
      'seatLabel', v_ticket.seat_label
    )
  );
end;
$$;
