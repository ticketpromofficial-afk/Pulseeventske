# TicketProm — VPS Production Deployment Guide

This guide walks through deploying **TicketProm** on a fresh Ubuntu 24.04 VPS using **Docker Compose + Caddy (automatic HTTPS) + Supabase + Safaricom Daraja M-Pesa**.

---

## 1. Apply Database Migrations in Supabase

Run these SQL scripts in order in your **Supabase SQL Editor**:
1. `supabase/migrations/002_production_schema.sql` (if not already applied)
2. `supabase/migrations/003_cms_admin_production.sql`
3. `supabase/migrations/004_kenya_market_and_security.sql`
4. `supabase/migrations/005_waitlist_and_transfers.sql`
5. `supabase/migrations/006_organizer_sponsorships_partners.sql`
6. `supabase/migrations/007_security_rls_and_indexes.sql`
7. `supabase/migrations/008_universal_ticket_engine.sql`
8. `supabase/migrations/009_payment_hardening.sql`
9. `supabase/migrations/010_notifications_and_staff.sql`
10. `supabase/migrations/011_marketing_and_analytics.sql`
11. `supabase/migrations/012_sponsorship_payment.sql`

This creates `site_settings`, `audit_logs`, `ticket_scans`, `event_staff`, `order_items`, `notification_logs`, the `event-posters` storage bucket, updated atomic RPCs (`reserve_tickets`, `reserve_order_items`, `confirm_reservation`, `release_tier_reservation`, `release_order_items_reservation`, `refund_order`, `expire_stale_orders`, `check_in_ticket`, `get_platform_kpis`), and strict RLS policies.

---

## 2. Provision Your VPS & Firewall

```bash
# SSH into your Ubuntu VPS
sudo apt update && sudo apt upgrade -y
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable

# Install Docker & Compose plugin
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

Point your domain DNS `A` record (`ticketprom.co.ke` & `www.ticketprom.co.ke`) to your VPS IP address.

---

## 3. Configure Production Environment

Clone the repository onto the VPS and create `.env`:

```bash
git clone <your-repo-url> /opt/ticket-promo
cd /opt/ticket-promo
cp .env.example .env
nano .env
```

Set all required production values in `.env`:
- `NEXT_PUBLIC_BASE_URL=https://ticketprom.co.ke`
- `APP_DOMAIN=ticketprom.co.ke`
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`
- `TICKET_SIGNING_SECRET` (at least 32 random characters: `openssl rand -hex 32`)
- `CRON_SECRET` (`openssl rand -hex 24`)
- `MPESA_ENV=production` + your live Safaricom Daraja `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_URL=https://ticketprom.co.ke/api/mpesa/callback`, `MPESA_CALLBACK_SECRET`
- `AFRICASTALKING_API_KEY`, `AFRICASTALKING_USERNAME`, `AFRICASTALKING_SENDER_ID`
- `EMAIL_FROM` (or `RESEND_FROM_EMAIL`) + either `RESEND_API_KEY` or `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS` (transactional email passes)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME`
- `ADMIN_ACCESS_KEY` (secret key used at `/admin/access` and admin account creation)
- `SUPABASE_DB_URL` (optional, for automated daily `pg_dump` backups via `scripts/backup-db.sh`)

---

## 4. Seed Initial Super Admin Account

Before or right after starting the app, create your super admin account in Supabase Auth + `profiles`:

```bash
node scripts/seed-admin.mjs
```

---

## 5. Build & Start Services

```bash
docker compose up -d --build
```

Verify health:
```bash
docker compose ps
curl -s https://ticketprom.co.ke/api/health
```

---

## 6. Post-Deploy Checklist
1. Sign in at `https://ticketprom.co.ke/admin/access` or `https://ticketprom.co.ke/login`.
2. Open `/admin` → **Site CMS** tab: verify Hero, About, Promotion pricing, and turn **off** `Allow Simulated Demo M-Pesa` once live Daraja credentials are active.
3. Open `/admin` → **Users & Roles** tab (or organizer `/dashboard` → **Gate Staff & Scans**) to add Gate Staff (`gate_staff`) and Organizer (`organizer`) accounts.
4. On gate devices, open `/scanner`, select the active event, and sync offline manifests before doors open so tickets verify even if venue connectivity drops.
5. Configure cron jobs on the VPS:
   - Order expiry & abandoned-recovery nudge (every minute):
     `* * * * * curl -s -H "Authorization: Bearer $CRON_SECRET" https://ticketprom.co.ke/api/orders/expire >/dev/null`
   - Daily PostgreSQL backup with 14-day retention (`scripts/backup-db.sh`):
     `30 2 * * * SUPABASE_DB_URL="$SUPABASE_DB_URL" /bin/bash /opt/ticket-promo/scripts/backup-db.sh >> /var/log/pulse-backup.log 2>&1`
