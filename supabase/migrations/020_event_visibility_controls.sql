alter table events drop constraint if exists events_status_check;
alter table events
  add constraint events_status_check
  check (status in ('draft', 'pending_review', 'published', 'paused', 'cancelled'));

update events
set status = 'published', updated_at = now()
where slug = 'sol-fest-nairobi-2026'
  and status <> 'published';
