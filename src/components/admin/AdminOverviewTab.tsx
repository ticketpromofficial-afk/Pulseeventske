"use client";

import Link from "next/link";
import { formatKES } from "@/lib/format";

export interface OverviewData {
  kpis: {
    grossRevenueKes: number;
    ticketRevenueKes: number;
    promoRevenueKes: number;
    totalTicketsIssued: number;
    checkedInCount: number;
    validCount: number;
    totalSold: number;
    totalCapacity: number;
    publishedEventsCount: number;
    pendingReviewsCount: number;
    activePromosCount: number;
    pendingOrdersCount: number;
  };
  pendingReviews: Array<{
    id: string;
    title: string;
    category: string;
    venue: string;
    starts_at: string;
    submitted_by_email?: string | null;
  }>;
  events: Array<{
    id: string;
    title: string;
    status: string;
    promo_level: number;
    ticket_tiers?: Array<{
      id: string;
      name: string;
      price_kes: number;
      capacity: number;
      sold: number;
      reserved: number;
    }>;
  }>;
  recentAudit: Array<{
    id: number;
    actor_email?: string | null;
    action: string;
    entity_type?: string | null;
    entity_id?: string | null;
    created_at: string;
  }>;
}

export default function AdminOverviewTab({
  data,
  onApproveEvent,
  onRejectEvent,
  onNavigate,
  onExpireStale,
}: {
  data: OverviewData | null;
  onApproveEvent: (id: string) => void;
  onRejectEvent: (id: string) => void;
  onNavigate: (tab: string) => void;
  onExpireStale: () => void;
}) {
  if (!data) {
    return (
      <div className="panel p-8 text-center text-sm text-[var(--mute)]">
        Loading live platform analytics…
      </div>
    );
  }

  const { kpis, pendingReviews, events, recentAudit } = data;
  const checkInPct =
    kpis.totalTicketsIssued > 0
      ? Math.round((kpis.checkedInCount / kpis.totalTicketsIssued) * 100)
      : 0;
  const capacityPct =
    kpis.totalCapacity > 0
      ? Math.round((kpis.totalSold / kpis.totalCapacity) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Gross Platform Revenue
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {formatKES(kpis.grossRevenueKes)}
          </div>
          <div className="text-xs text-[var(--mute)] mt-1">
            Tickets: {formatKES(kpis.ticketRevenueKes)} • Promos: {formatKES(kpis.promoRevenueKes)}
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Tickets Sold / Capacity
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.totalSold.toLocaleString()}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              / {kpis.totalCapacity.toLocaleString()}
            </span>
          </div>
          <div className="w-full bg-[var(--bg)] h-2 rounded-full mt-3 overflow-hidden border border-[var(--line)]">
            <div
              className="bg-[var(--a)] h-full rounded-full transition-all"
              style={{ width: `${Math.min(100, capacityPct)}%` }}
            />
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Gate Check-Ins
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.checkedInCount}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              / {kpis.totalTicketsIssued}
            </span>
          </div>
          <div className="text-xs text-emerald-400 mt-1">
            {checkInPct}% admitted •{" "}
            <Link href="/scanner" className="underline">
              Open Scanner
            </Link>
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Operations Queue
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.pendingReviewsCount}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              events pending
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--mute)] mt-1">
            <span>{kpis.pendingOrdersCount} pending orders</span>
            <button
              type="button"
              onClick={onExpireStale}
              className="text-[var(--a)] hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs"
            >
              Run Expiry Sweep
            </button>
          </div>
        </div>
      </div>

      {/* Pending Event Approvals */}
      {pendingReviews.length > 0 && (
        <div className="panel !p-5 border-amber-500/40 bg-amber-950/20">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-amber-200" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Pending Event Submissions ({pendingReviews.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("events")}
              className="text-xs text-[var(--a)] hover:underline bg-transparent border-0 cursor-pointer"
            >
              Manage all events →
            </button>
          </div>
          <div className="space-y-3">
            {pendingReviews.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg)]/80 border border-[var(--line)]"
              >
                <div>
                  <div className="font-bold text-sm">{ev.title}</div>
                  <div className="text-xs text-[var(--mute)]">
                    {ev.category} • {ev.venue} •{" "}
                    {ev.submitted_by_email ? `Submitted by ${ev.submitted_by_email}` : "Public submission"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApproveEvent(ev.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-bold cursor-pointer border-0"
                  >
                    ✓ Approve &amp; Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectEvent(ev.id)}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 border border-red-500/40 text-xs font-semibold cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Event Capacity & Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel !p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Active Event Inventory
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("events")}
              className="text-xs text-[var(--a)] hover:underline bg-transparent border-0 cursor-pointer"
            >
              Edit Events →
            </button>
          </div>
          <div className="space-y-4">
            {events.slice(0, 6).map((ev) => {
              const tiers = ev.ticket_tiers || [];
              const cap = tiers.reduce((s, t) => s + t.capacity, 0);
              const sold = tiers.reduce((s, t) => s + t.sold, 0);
              const pct = cap > 0 ? Math.round((sold / cap) * 100) : 0;
              return (
                <div key={ev.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold truncate max-w-[230px]">
                      {ev.title}
                    </span>
                    <span className="text-[var(--mute)]">
                      {sold} / {cap} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-[var(--bg)] h-2 rounded-full overflow-hidden border border-[var(--line)]">
                    <div
                      className="bg-emerald-400 h-full rounded-full"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {events.length === 0 && (
              <p className="text-xs text-[var(--mute)]">No events created yet.</p>
            )}
          </div>
        </div>

        <div className="panel !p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Recent Platform Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="text-xs text-[var(--a)] hover:underline bg-transparent border-0 cursor-pointer"
            >
              Full Audit Log →
            </button>
          </div>
          <div className="divide-y divide-[var(--line)]/50 max-h-72 overflow-y-auto">
            {recentAudit.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-[var(--a)] font-semibold">
                    {item.action}
                  </span>
                  <div className="text-[11px] text-[var(--mute)] truncate">
                    {item.actor_email || "system"}
                    {item.entity_id ? ` • ${item.entity_id.slice(0, 14)}` : ""}
                  </div>
                </div>
                <span className="text-[10px] text-[var(--mute)] whitespace-nowrap">
                  {new Date(item.created_at).toLocaleString("en-KE", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
            {recentAudit.length === 0 && (
              <p className="text-xs text-[var(--mute)] py-4">No activity logged yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
