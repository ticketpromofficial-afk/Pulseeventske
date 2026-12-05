# Deploying TicketProm to Vercel (Pre-VPS Launch Guide)

This guide prepares **TicketProm** for hosting on Vercel before migrating to a dedicated VPS later. Docker standalone builds remain intact via `DOCKER_BUILD=1` in [Dockerfile](Dockerfile).

---

## 1. Apply Supabase Database Migrations

In your Supabase project's **SQL Editor**, ensure migrations `001` through `012` have all been executed in order, including the latest sponsorship fee migration:

- `supabase/migrations/012_sponsorship_payment.sql` (adds `fee_kes`, `payment_status`, `checkout_request_id`, `mpesa_receipt`, and `sponsorship` order settlement to `confirm_reservation`).

---

## 2. Configure Vercel Environment Variables

In **Vercel Project Settings -> Environment Variables** (Production & Preview), configure:

### Required Core & Supabase
- `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — Supabase publishable/anon key
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase secret/service-role key (`sb_secret_...` or JWT service key; keep server-only)
- `NEXT_PUBLIC_BASE_URL` — canonical public domain (`https://ticketprom.co.ke` or your `https://<project>.vercel.app` URL)

### Security & Signing Secrets (generate long random 32+ char strings)
- `TICKET_SIGNING_SECRET` — HMAC secret for QR ticket & order access tokens
- `CRON_SECRET` — bearer token verified by `/api/orders/expire` (Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` when set)
- `ADMIN_ACCESS_KEY` — Admin Portal access key used on `/admin/access` and admin account creation (defaults to `Tickopromio@2030` if unset)

### M-Pesa Daraja (Production or Sandbox)
- `MPESA_ENV` — `production` or `sandbox`
- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_PASSKEY`
- `MPESA_SHORTCODE`
- `MPESA_CALLBACK_SECRET` — appended to callback URLs automatically
- `MPESA_CALLBACK_URL` *(optional)* — defaults cleanly to `https://<NEXT_PUBLIC_BASE_URL or VERCEL_PROJECT_PRODUCTION_URL>/api/mpesa/callback`

### Optional Email / SMS Notifications
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- `AFRICASTALKING_API_KEY`, `AFRICASTALKING_USERNAME`, `AFRICASTALKING_SENDER_ID`

---

## 3. Vercel Cron & Reservation Expiry

- `vercel.json` configures a Hobby-tier daily cron (`0 2 * * *`) hitting `GET /api/orders/expire`.
- For faster 1-minute ticket reservation expiry sweeps:
  - **Vercel Pro**: update `vercel.json` schedule to `* * * * *`, OR
  - **Free External Cron** (e.g. `cron-job.org` or GitHub Actions): call `POST https://<your-domain>/api/orders/expire` every 2–5 minutes with header `Authorization: Bearer <CRON_SECRET>`.

---

## 4. Deploy & Verify Post-Deploy Checklist

1. Connect the repository in Vercel with Root Directory set to the project folder and framework **Next.js**.
2. Deploy (`vercel --prod` or push to `main`).
3. Verify `/api/health` returns `200 OK` and check `/sitemap.xml` and `/robots.txt` render your public domain URLs.
4. Submit the homepage sitemap (`https://<your-domain>/sitemap.xml`) in **Google Search Console**.
5. Test Organizer Sign Up (`/login?tab=register`) and M-Pesa checkout / sponsorship payment flow.

---

## 5. Later Migration to VPS

When ready to move to your VPS, no code changes are needed — follow `DEPLOY_VPS.md`. `Dockerfile` sets `ENV DOCKER_BUILD=1` so `output: "standalone"` builds automatically inside Docker while Vercel uses native serverless output.
