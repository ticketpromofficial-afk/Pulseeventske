"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileEdit,
  Calendar,
  CreditCard,
  Ticket,
  Megaphone,
  Users,
  Activity,
  LogOut,
  ExternalLink,
  RefreshCw,
  Tag,
  Handshake,
  Repeat,
} from "lucide-react";
import AdminOverviewTab, { type OverviewData } from "./AdminOverviewTab";
import AdminCmsTab from "./AdminCmsTab";
import AdminEventsTab, { type AdminEvent } from "./AdminEventsTab";
import AdminOrdersTab, { type AdminOrder } from "./AdminOrdersTab";
import AdminTicketsTab, { type AdminTicket } from "./AdminTicketsTab";
import AdminPromosTab, { type AdminPromotion } from "./AdminPromosTab";
import AdminGrowthTab from "./AdminGrowthTab";
import AdminSponsorsTab from "./AdminSponsorsTab";
import AdminResaleTab, { type AdminResaleListing } from "./AdminResaleTab";
import AdminUsersTab, { type AdminUserRow } from "./AdminUsersTab";
import AdminAuditTab, {
  type AuditLogRow,
  type TicketScanRow,
} from "./AdminAuditTab";
import ThemeToggle from "@/components/ui/ThemeToggle";
import BackButton from "@/components/ui/BackButton";
import { DEFAULT_CMS, type SiteCmsData } from "@/lib/cms";
import type { SponsorshipApplicationRecord } from "@/lib/sponsorships";

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "cms", label: "Site CMS", icon: FileEdit },
  { id: "events", label: "Events & Tiers", icon: Calendar },
  { id: "sponsorships", label: "Sponsorships", icon: Handshake },
  { id: "orders", label: "Orders & M-Pesa", icon: CreditCard },
  { id: "tickets", label: "Tickets & Passes", icon: Ticket },
  { id: "resale", label: "Resale Desk", icon: Repeat },
  { id: "promotions", label: "Promotions", icon: Megaphone },
  { id: "growth", label: "Codes & Payouts", icon: Tag },
  { id: "users", label: "Users & Roles", icon: Users },
  { id: "audit", label: "Activity Log", icon: Activity },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function AdminShell({
  userEmail,
  userName,
}: {
  userEmail: string;
  userName: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("overview");
  const [toastMsg, setToastMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [cms, setCms] = useState<SiteCmsData>(DEFAULT_CMS);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [promotions, setPromotions] = useState<AdminPromotion[]>([]);
  const [sponsorships, setSponsorships] = useState<SponsorshipApplicationRecord[]>([]);
  const [resaleListings, setResaleListings] = useState<AdminResaleListing[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [ticketScans, setTicketScans] = useState<TicketScanRow[]>([]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, cmsRes, evRes, ordRes, tktRes, prmRes, spRes, resRes, usrRes, audRes] =
        await Promise.all([
          fetch("/api/admin/overview"),
          fetch("/api/admin/cms"),
          fetch("/api/admin/events"),
          fetch("/api/admin/orders"),
          fetch("/api/admin/tickets"),
          fetch("/api/admin/promotions"),
          fetch("/api/admin/sponsorships"),
          fetch("/api/admin/resale"),
          fetch("/api/admin/users"),
          fetch("/api/admin/audit"),
        ]);

      if (ovRes.ok) setOverview(await ovRes.json());
      if (cmsRes.ok) {
        const d = await cmsRes.json();
        if (d.cms) setCms(d.cms);
      }
      if (evRes.ok) setEvents((await evRes.json()).events || []);
      if (ordRes.ok) setOrders((await ordRes.json()).orders || []);
      if (tktRes.ok) setTickets((await tktRes.json()).tickets || []);
      if (prmRes.ok) setPromotions((await prmRes.json()).promotions || []);
      if (spRes.ok) setSponsorships((await spRes.json()).applications || []);
      if (resRes.ok) setResaleListings((await resRes.json()).listings || []);
      if (usrRes.ok) setUsers((await usrRes.json()).users || []);
      if (audRes.ok) {
        const d = await audRes.json();
        setAuditLogs(d.auditLogs || []);
        setTicketScans(d.ticketScans || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveCms = async (updated: SiteCmsData) => {
    const res = await fetch("/api/admin/cms", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: updated }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Failed to update CMS");
      return;
    }
    setCms(data.cms);
    notify("CMS updated and published live!");
    await loadAll();
  };

  const handleApproveEvent = async (id: string) => {
    const res = await fetch(`/api/admin/events/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "published" }),
    });
    if (res.ok) {
      notify("Event approved and published!");
      await loadAll();
    }
  };

  const handleRejectEvent = async (id: string) => {
    const reason = prompt("Optional rejection reason:", "Does not meet event guidelines");
    if (reason === null) return;
    const res = await fetch(`/api/admin/events/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled", rejection_reason: reason }),
    });
    if (res.ok) {
      notify("Event rejected.");
      await loadAll();
    }
  };

  const handleExpireStale = async () => {
    const res = await fetch("/api/orders/expire", { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      notify(data.message || "Expiry sweep complete.");
      await loadAll();
    }
  };

  const handleLogout = async () => {
    await Promise.all([
      fetch("/api/auth/logout", { method: "POST" }),
      fetch("/api/admin/unlock", { method: "DELETE" }),
    ]);
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-[var(--line)] bg-[var(--surface)] p-4 flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center justify-between lg:block mb-4 lg:mb-6">
            <div>
              <Link href="/" className="text-lg font-extrabold no-underline" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                <span className="grad-text">TicketProm</span> Admin
              </Link>
              <div className="text-[11px] text-[var(--mute)] truncate max-w-[200px]">
                {userName} • {userEmail}
              </div>
            </div>
            <Link
              href="/"
              target="_blank"
              className="lg:hidden btn ghost text-xs !py-1.5 !px-3"
            >
              Live Site ↗
            </Link>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border-0 text-left ${
                    active
                      ? "kenya-flag-selected"
                      : "bg-transparent text-[var(--mute)] hover:bg-[var(--bg)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                  {t.id === "events" && (overview?.kpis.pendingReviewsCount || 0) > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500 text-black font-bold">
                      {overview?.kpis.pendingReviewsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-2 pt-4 border-t border-[var(--line)]">
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[var(--mute)] hover:text-[var(--ink)] hover:bg-white/5 no-underline"
          >
            <ExternalLink className="w-4 h-4" /> View Live Site
          </Link>
          <Link
            href="/scanner"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[var(--mute)] hover:text-[var(--ink)] hover:bg-white/5 no-underline"
          >
            <Ticket className="w-4 h-4" /> Gate Scanner
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="kenya-flag-btn !justify-start !min-h-0 !py-2 !px-3 !text-xs"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref="/" label="Back" />
            <h1 className="text-2xl sm:text-3xl font-extrabold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              {TABS.find((t) => t.id === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="btn ghost text-xs !py-2 !px-3 !min-h-0 gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden btn ghost text-xs !py-2 !px-3 !min-h-0"
            >
              Sign Out
            </button>
          </div>
        </div>

        {tab === "overview" && (
          <AdminOverviewTab
            data={overview}
            onApproveEvent={handleApproveEvent}
            onRejectEvent={handleRejectEvent}
            onNavigate={(next) => setTab(next as TabId)}
            onExpireStale={handleExpireStale}
          />
        )}
        {tab === "cms" && (
          <AdminCmsTab cms={cms} events={events} onSave={handleSaveCms} />
        )}
        {tab === "events" && (
          <AdminEventsTab events={events} onRefresh={loadAll} notify={notify} />
        )}
        {tab === "sponsorships" && (
          <AdminSponsorsTab
            applications={sponsorships}
            onRefresh={loadAll}
            notify={notify}
          />
        )}
        {tab === "orders" && (
          <AdminOrdersTab orders={orders} onRefresh={loadAll} notify={notify} />
        )}
        {tab === "tickets" && (
          <AdminTicketsTab
            tickets={tickets}
            events={events}
            onRefresh={loadAll}
            notify={notify}
          />
        )}
        {tab === "resale" && (
          <AdminResaleTab
            listings={resaleListings}
            onRefresh={loadAll}
            notify={notify}
          />
        )}
        {tab === "promotions" && (
          <AdminPromosTab
            promotions={promotions}
            events={events}
            onRefresh={loadAll}
            notify={notify}
          />
        )}
        {tab === "growth" && (
          <AdminGrowthTab events={events} notify={notify} />
        )}
        {tab === "users" && (
          <AdminUsersTab users={users} onRefresh={loadAll} notify={notify} />
        )}
        {tab === "audit" && (
          <AdminAuditTab auditLogs={auditLogs} ticketScans={ticketScans} />
        )}
      </main>

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[var(--card)] border border-[var(--ink)] text-[var(--ink)] text-sm font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
