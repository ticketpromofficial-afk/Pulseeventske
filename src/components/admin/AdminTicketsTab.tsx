"use client";

import { useState } from "react";
import Link from "next/link";
import type { AdminEvent } from "./AdminEventsTab";

export interface AdminTicket {
  id: string;
  code: string;
  phone: string;
  status: "valid" | "used" | "void";
  used_at?: string | null;
  created_at: string;
  events?: { id: string; title: string } | null;
  ticket_tiers?: { id: string; name: string; price_kes: number } | null;
  orders?: { mpesa_receipt?: string | null; buyer_name?: string | null } | null;
}

export default function AdminTicketsTab({
  tickets,
  events,
  onRefresh,
  notify,
}: {
  tickets: AdminTicket[];
  events: AdminEvent[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [showCompModal, setShowCompModal] = useState(false);
  const [compEventId, setCompEventId] = useState(events[0]?.id || "");
  const [compTierId, setCompTierId] = useState(
    events[0]?.ticket_tiers?.[0]?.id || ""
  );
  const [compPhone, setCompPhone] = useState("");
  const [compName, setCompName] = useState("");
  const [compQty, setCompQty] = useState(1);
  const [issuing, setIssuing] = useState(false);

  const selectedEvent = events.find((e) => e.id === compEventId) || events[0];
  const activeTiers = selectedEvent?.ticket_tiers || [];

  const filtered = tickets.filter((t) => {
    const q = search.toLowerCase();
    return (
      !q ||
      t.code.toLowerCase().includes(q) ||
      t.phone.toLowerCase().includes(q) ||
      (t.events?.title || "").toLowerCase().includes(q) ||
      (t.orders?.mpesa_receipt || "").toLowerCase().includes(q)
    );
  });

  const handleAction = async (
    id: string,
    action: "void" | "reinstate" | "resend_sms"
  ) => {
    const res = await fetch(`/api/admin/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok) {
      notify(
        action === "resend_sms"
          ? `SMS dispatched${data.sms?.simulated ? " (simulated)" : ""}.`
          : `Ticket ${action} completed.`
      );
      await onRefresh();
    } else {
      notify(data.error || "Failed to update ticket");
    }
  };

  const handleIssueComp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssuing(true);
    try {
      const res = await fetch("/api/admin/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: compEventId || selectedEvent?.id,
          tierId: compTierId || activeTiers[0]?.id,
          phone: compPhone,
          buyerName: compName,
          quantity: compQty,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to issue ticket");
      notify(`Issued ${data.tickets?.length || 1} complimentary pass(es)!`);
      setShowCompModal(false);
      setCompPhone("");
      setCompName("");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Issue failed");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          placeholder="Search ticket code, phone, event, receipt…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="!py-2 !text-xs max-w-sm"
        />
        <div className="flex gap-2">
          <Link href="/scanner" className="btn ghost text-xs">
            Open Gate Scanner
          </Link>
          <button
            type="button"
            onClick={() => {
              const ev = events[0];
              if (ev) {
                setCompEventId(ev.id);
                setCompTierId(ev.ticket_tiers?.[0]?.id || "");
              }
              setShowCompModal(true);
            }}
            className="btn text-xs font-bold"
          >
            + Issue Comp Pass
          </button>
        </div>
      </div>

      <div className="panel !p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--mute)]">
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Event / Tier</th>
              <th className="py-2.5 px-3">Holder Phone</th>
              <th className="py-2.5 px-3">Receipt</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]/50">
            {filtered.map((t) => (
              <tr key={t.id} className="hover:bg-white/[0.02]">
                <td className="py-3 px-3 font-mono font-bold text-[var(--a)]">
                  {t.code}
                </td>
                <td className="py-3 px-3">
                  <div className="font-semibold">{t.events?.title || "Event"}</div>
                  <div className="text-[10px] text-[var(--mute)]">
                    {t.ticket_tiers?.name || "Pass"}
                  </div>
                </td>
                <td className="py-3 px-3 font-mono">
                  <div>{t.phone}</div>
                  {t.orders?.buyer_name && (
                    <div className="text-[10px] text-[var(--mute)]">{t.orders.buyer_name}</div>
                  )}
                </td>
                <td className="py-3 px-3 font-mono text-[var(--mute)]">
                  {t.orders?.mpesa_receipt || "—"}
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      t.status === "valid"
                        ? "bg-teal-500/20 text-teal-300"
                        : t.status === "used"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-red-500/20 text-red-300"
                    }`}
                  >
                    {t.status}
                  </span>
                </td>
                <td className="py-3 px-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      href={`/tickets/${t.code}`}
                      target="_blank"
                      className="px-2 py-1 rounded bg-white/5 border border-[var(--line)] text-[10px]"
                    >
                      Pass ↗
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleAction(t.id, "resend_sms")}
                      className="px-2 py-1 rounded bg-white/5 border border-[var(--line)] text-[10px] cursor-pointer"
                    >
                      Resend SMS
                    </button>
                    {t.status !== "void" ? (
                      <button
                        type="button"
                        onClick={() => handleAction(t.id, "void")}
                        className="px-2 py-1 rounded bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] cursor-pointer"
                      >
                        Void
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAction(t.id, "reinstate")}
                        className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] cursor-pointer"
                      >
                        Reinstate
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="text-center text-xs text-[var(--mute)] py-6">No tickets found.</p>
        )}
      </div>

      {showCompModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleIssueComp}
            className="panel !p-6 max-w-md w-full bg-[var(--card)] space-y-4"
          >
            <h3 className="text-lg font-bold" style={{ fontFamily: "Syne" }}>
              Issue Complimentary / VIP Pass
            </h3>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Event</label>
              <select
                value={compEventId}
                onChange={(e) => {
                  setCompEventId(e.target.value);
                  const found = events.find((ev) => ev.id === e.target.value);
                  setCompTierId(found?.ticket_tiers?.[0]?.id || "");
                }}
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Tier</label>
              <select
                value={compTierId}
                onChange={(e) => setCompTierId(e.target.value)}
              >
                {activeTiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Recipient Phone (Kenya)</label>
              <input
                required
                placeholder="0712 345 678"
                value={compPhone}
                onChange={(e) => setCompPhone(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Guest Name</label>
              <input
                placeholder="VIP Guest / Media"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                max={10}
                value={compQty}
                onChange={(e) => setCompQty(Number(e.target.value) || 1)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCompModal(false)}
                className="btn ghost text-xs"
              >
                Cancel
              </button>
              <button type="submit" disabled={issuing} className="btn text-xs font-bold">
                {issuing ? "Issuing…" : "Issue & Send SMS"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
