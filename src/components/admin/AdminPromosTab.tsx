"use client";

import { useState } from "react";
import { formatKES } from "@/lib/format";
import type { AdminEvent } from "./AdminEventsTab";

export interface AdminPromotion {
  id: string;
  event_id: string;
  package: string;
  amount_kes: number;
  paid: boolean;
  status: string;
  mpesa_receipt?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  created_at: string;
  events?: { id: string; title: string; promo_level: number } | null;
}

export default function AdminPromosTab({
  promotions,
  events,
  onRefresh,
  notify,
}: {
  promotions: AdminPromotion[];
  events: AdminEvent[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [grantEventId, setGrantEventId] = useState(events[0]?.id || "");
  const [grantPkg, setGrantPkg] = useState<"boost" | "spotlight" | "takeover">("spotlight");
  const [grantDays, setGrantDays] = useState(7);

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/promotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: grantEventId || events[0]?.id,
        packageId: grantPkg,
        durationDays: grantDays,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      notify(data.message || "Promotion activated!");
      await onRefresh();
    } else {
      notify(data.error || "Failed to grant promotion");
    }
  };

  const handleRevoke = async (promotionId: string, eventId: string) => {
    const res = await fetch("/api/admin/promotions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ promotionId, eventId, action: "revoke" }),
    });
    if (res.ok) {
      notify("Promotion revoked.");
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleGrant} className="panel !p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Grant Promo to Event</label>
          <select
            value={grantEventId}
            onChange={(e) => setGrantEventId(e.target.value)}
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Package</label>
          <select
            value={grantPkg}
            onChange={(e) => setGrantPkg(e.target.value as "boost" | "spotlight" | "takeover")}
          >
            <option value="boost">Boost (Level 1)</option>
            <option value="spotlight">Spotlight (Level 2)</option>
            <option value="takeover">Takeover (Level 3)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Duration (Days)</label>
          <input
            type="number"
            min={1}
            max={90}
            value={grantDays}
            onChange={(e) => setGrantDays(Number(e.target.value) || 7)}
          />
        </div>
        <button type="submit" className="btn text-xs font-bold">
          Grant Promotion
        </button>
      </form>

      <div className="panel !p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--mute)]">
              <th className="py-2.5 px-3">Event</th>
              <th className="py-2.5 px-3">Package</th>
              <th className="py-2.5 px-3">Amount</th>
              <th className="py-2.5 px-3">Receipt</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Ends</th>
              <th className="py-2.5 px-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]/50">
            {promotions.map((p) => (
              <tr key={p.id}>
                <td className="py-3 px-3 font-semibold">{p.events?.title || p.event_id}</td>
                <td className="py-3 px-3 uppercase font-bold text-[var(--a)]">{p.package}</td>
                <td className="py-3 px-3">{formatKES(p.amount_kes)}</td>
                <td className="py-3 px-3 font-mono text-[var(--mute)]">{p.mpesa_receipt || "—"}</td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      p.status === "active"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-[var(--mute)]"
                    }`}
                  >
                    {p.status}
                  </span>
                </td>
                <td className="py-3 px-3 text-[var(--mute)]">
                  {p.ends_at ? new Date(p.ends_at).toLocaleDateString("en-KE") : "—"}
                </td>
                <td className="py-3 px-3">
                  <div className="flex flex-wrap gap-1.5">
                    {p.status === "active" && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(p.id, p.event_id)}
                        className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                      >
                        Revoke
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Delete ${p.package} promotion record?`)) return;
                        const res = await fetch(
                          `/api/admin/promotions?id=${encodeURIComponent(p.id)}`,
                          { method: "DELETE" }
                        );
                        if (res.ok) {
                          notify("Promotion deleted.");
                          await onRefresh();
                        } else {
                          notify("Failed to delete promotion.");
                        }
                      }}
                      className="btn ghost !min-h-0 !py-1 !px-2.5 !text-[10px]"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {promotions.length === 0 && (
          <p className="text-center text-xs text-[var(--mute)] py-6">No promotion campaigns yet.</p>
        )}
      </div>
    </div>
  );
}
