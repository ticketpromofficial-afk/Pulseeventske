# TicketProm ⚡🇰🇪

> **Next-generation ticketing, event marketing, and gate access platform tailored for the Kenyan live event ecosystem.**

Built with **Next.js 15 (App Router)**, **React 19**, **Three.js**, **Tailwind CSS**, **Supabase (PostgreSQL + RLS)**, and **Safaricom Daraja API (M-Pesa STK Push)**.

---

## 🌟 Key Features

### 1. Ultra-Realistic 3D WebGL Visual Experiences
- **Dynamic 3D Tunnel**: Infinite neon-lit cylindrical geometry responding to pointer position on the homepage.
- **Scroll-Reactive 3D Event Detail Modal (`#dv`)**: Three distinct Three.js WebGL procedural scenes replacing traditional static modal backgrounds:
  - 🎸 **Festival Scene** *(Music, Sports, Comedy)*: Volumetric sweeping laser beams (additive blending), oscillating HSL hues, 1,800 haze particles, bobbing silhouette crowd.
  - 🌐 **Conference Scene** *(Conference, Other)*: 48 floating icosahedral holographic data nodes, dynamic Euclidean connection lines (<150px), dual orbital torus rings, sweeping spotlight.
  - 🌅 **Beach Scene** *(Nightlife, Food & Culture)*: 3D procedural ocean plane with compound sine wave displacement, scroll-reactive sunset-to-night celestial descent, palm frond sway animation, floating embers.

### 2. Kenya-Native Commerce (M-Pesa STK Push)
- **Instant Checkout**: Prompts Safaricom subscribers directly on their mobile device via Daraja Express STK push (`processrequest`).
- **Phone Normalization**: Transparently handles Kenyan number formats (`0712...`, `0110...`, `2547...`, `+254...`).
- **Two-Tier Reservation Engine**:
  - **Atomic Database Locks**: PostgreSQL row-level locks (`SELECT ... FOR UPDATE`) in `reserve_tickets()` to prevent overselling high-demand drops.
  - **Graceful Sandbox/Demo Mode**: Built-in in-memory order store and simulated M-Pesa STK push for instant testing without live gateway credentials.
- **Idempotent Webhook Handler**: Secure `/api/mpesa/callback` route logging all transactions to `payment_events`, confirming reservations, and preventing duplicate ticket issuance.

### 3. Offline-First PWA Gate Scanner (`/scanner`)
- **PWA Ready**: Installable to mobile home screen with offline service worker (`public/sw.js`).
- **Offline Ticket Cache**: IndexedDB local storage pre-caches valid ticket hashes for gate scanning in low-connectivity venues (e.g. Carnivore Grounds, Uhuru Gardens, Diani Beach).
- **Camera QR Scanner**: Cross-browser camera QR scanning powered by `@zxing/browser` (`BrowserQRCodeReader`), with manual code fallback and multi-day scan tracking.
- **Audio-Haptic Feedback**: Web Audio API synthesized tones (rising sine chime for valid entry, square beeps for already used, sawtooth buzz for invalid) with device vibration.
- **Conflict-Aware Queue Sync**: Scans performed offline sync to `/api/tickets/offline-sync` with duplicate/already-used conflict detection (`offline_conflict`).

### 4. Organizer Analytics Dashboard (`/dashboard`)
- **Multi-Tab Workspace**: Overview & Attendee Register, Events & Universal Multi-Tier Editor (with poster upload & format/stream controls), Self-Service Promos & Affiliates, Gate Staff & Live Scans Monitor, and Payout Balances & Sponsorships.
- **Net & Gross Revenue Metrics**: Real-time gross ticket volume and net organizer payouts from verified M-Pesa settlements in KES.
- **One-Click CSV Export**: Download complete attendee manifests for gate ops or sponsor reporting.

### 5. Guest Order Hub, Digital Passes & PDFs (`/orders/[id]`, `/tickets/[code]`)
- **Guest Checkout & Order Recovery**: No mandatory account signup; recover tickets via Email + Order ID or M-Pesa Phone + Receipt on `/my-tickets`.
- **Cryptographic Tamper-Proofing**: Tickets verified via HMAC-SHA256 signature and per-pass/order retrieval tokens (`?t=`).
- **PDF & Email Delivery**: Instant client-side PDF ticket download (`jsPDF` + QR matrix) and HTML email receipts via Resend or Nodemailer SMTP.

### 6. Automated Order Expiry Cron
- **Vercel Cron Integration** (`vercel.json`): Runs `/api/orders/expire` every minute.
- **Auto-Release Stale Stock**: Orders where buyers do not complete M-Pesa PIN entry within 5 minutes are marked expired, automatically returning reserved tickets to available inventory.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | [Next.js 15.1](https://nextjs.org/) (App Router, SSG & Dynamic SSR) |
| **UI Library** | [React 19](https://react.dev/), [Tailwind CSS v4](https://tailwindcss.com/) |
| **3D & Graphics** | [Three.js](https://threejs.org/), WebGL, HTML5 Canvas 2D |
| **Database & Auth** | [Supabase](https://supabase.com/) (PostgreSQL 15, Row-Level Security, Atomic RPC Functions) |
| **Payment Gateway**| [Safaricom Daraja API](https://developer.safaricom.co.ke/) (Lipa Na M-Pesa Online STK Push & Reconcile) |
| **Messaging & PDF**| [Africa's Talking](https://africastalking.com/) (SMS), Resend / Nodemailer SMTP, `jsPDF` |
| **PWA & Scanner** | Service Worker, IndexedDB, `@zxing/browser`, Web Audio API |
| **Deployment** | Docker Compose + Caddy (VPS) or Vercel |

---

## 🚀 Quick Start

### 1. Clone & Install
```bash
git clone https://github.com/kayldanie-cmyk/Pulseeventske.git
cd ticket-promo
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and add your credentials:
```bash
cp .env.example .env.local
```

### 3. Run Supabase Database Migrations
Run the SQL migration scripts in `supabase/migrations/` in numeric order (`002_production_schema.sql` through `011_marketing_and_analytics.sql`) in your Supabase SQL Editor:
- Creates tables (`profiles`, `events`, `ticket_tiers`, `orders`, `order_items`, `tickets`, `payment_events`, `event_staff`, `ticket_scans`, `notification_logs`, `promo_codes`, `affiliate_links`, `sponsorship_requests`, `audit_logs`, `site_settings`).
- Installs atomic RPCs (`reserve_tickets`, `reserve_order_items`, `confirm_reservation`, `refund_order`, `expire_stale_orders`, `check_in_ticket`, `get_platform_kpis`).
- Enforces Row-Level Security (RLS) policies and privilege-escalation triggers.

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 📱 Routes & Pages

| Route | Description |
| :--- | :--- |
| `/` | Homepage with 3D neon tunnel, curated events, live ticket modal, and M-Pesa checkout |
| `/events` | Filterable event catalog with category pills, date search, and price sorting |
| `/events/[id]` | Event detail pages with Schema.org JSON-LD structured data and OpenGraph tags |
| `/dashboard` | Organizer hub with revenue KPIs, multi-tier editor, promos/affiliates, gate staff & payouts |
| `/scanner` | Gate control PWA scanner with `@zxing/browser` QR camera reader, offline sync, and audio feedback |
| `/orders/[id]` | Token-authenticated Guest Order Hub with multi-pass PDF downloads and private online stream access |
| `/tickets/[code]` | Token-protected digital ticket pass with SVG QR matrix, PDF export, and HMAC verification |
| `/my-tickets` | Guest order & pass recovery using Email + Order ID or M-Pesa Phone + Receipt |
| `/about` | Platform mission, organizer partnership information, and contact details |
| `/api/checkout` | Initiates M-Pesa STK push (or instant free 0 KES passes) and handles atomic multi-tier reservation |
| `/api/mpesa/callback` | Safaricom Daraja webhook receiver for idempotent payment confirmation & late-callback protection |
| `/api/tickets/verify` | Event-scoped gate scanner verification endpoint with atomic `check_in_ticket` RPC |
| `/api/orders/expire` | Cron endpoint reconciling pending Daraja orders, releasing stale stock, and sending abandoned recovery nudges |

---

## 🔒 Security & Privacy

- **Zero Secrets Committed**: All API keys, consumer secrets, passkeys, and service role tokens are kept in `.env.local` and excluded via `.gitignore`.
- **HMAC-SHA256 Signatures**: Ticket passes cannot be forged or counterfeited without the server-side signing secret.
- **Row-Level Security (RLS)**: Client access to orders and payment tables is strictly gated.
- **Idempotent Webhooks**: Double-processing of M-Pesa callbacks is rejected using unique receipt number checks.

---

## 📄 License

Proprietary © TicketProm (`ticketprom.co.ke`). All rights reserved.
