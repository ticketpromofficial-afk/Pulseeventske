"use client";

import { useState, useEffect, useCallback } from "react";
import { formatKES } from "@/lib/format";
import type { AdminEvent } from "./AdminEventsTab";

interface PromoCodeRow {
  id: string;
  code: string;
  discount_type: "percent" | "fixed_kes";
  discount_value: number;
  used_count: number;
  max_uses?: number | null;
  is_active: boolean;
  events?: { title: string } | null;
}

interface AffiliateRow {
  id: string;
  code: string;
  promoter_name?: string | null;
  promoter_phone?: string | null;
  commission_pct: number;
  uses_count: number;
  revenue_kes: number;
  is_active: boolean;
  events?: { id: string; title: string; slug?: string } | null;
}

interface PayoutSummary {
  eventId: string;
  eventTitle: string;
  organizerId: string | null;
  grossKes: number;
  feeKes: number;
  paidOutKes: number;
  netBalanceKes: number;
}

interface PayoutRow {
  id: string;
  event_id: string;
  gross_kes: number;
  fee_kes: number;
  net_kes: number;
  payout_phone: string;
  mpesa_reference?: string | null;
  status: "pending" | "processing" | "paid";
  created_at: string;
  events?: { title: string } | null;
}

export default function AdminGrowthTab({
  events,
  notify,
}: {
  events: AdminEvent[];
  notify: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<"promos" | "affiliates" | "payouts">("promos");
  const [promoCodes, setPromoCodes] = useState<PromoCodeRow[]>([]);
  const [affiliates, setAffiliates] = useState<AffiliateRow[]>([]);
  const [summaries, setSummaries] = useState<PayoutSummary[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [campaigns, setCampaigns] = useState<{
    promoConversions: number;
    promoRevenueKes: number;
    totalDiscountGivenKes: number;
    affiliateConversions: number;
    affiliateRevenueKes: number;
    recoverySentCount: number;
  } | null>(null);

  // Promo form
  const [pCode, setPCode] = useState("");
  const [pEventId, setPEventId] = useState("");
  const [pType, setPType] = useState<"percent" | "fixed_kes">("percent");
  const [pVal, setPVal] = useState(15);
  const [pMaxUses, setPMaxUses] = useState("");

  // Affiliate form
  const [aEventId, setAEventId] = useState(events[0]?.id || "");
  const [aCode, setACode] = useState("");
  const [aName, setAName] = useState("");
  const [aPhone, setAPhone] = useState("");
  const [aPct, setAPct] = useState(10);

  // Payout form
  const [payEventId, setPayEventId] = useState("");
  const [payPhone, setPayPhone] = useState("");
  const [payAmount, setPayAmount] = useState(0);
  const [payRef, setPayRef] = useState("");

  const loadData = useCallback(async () => {
    const [pcRes, payRes, anRes] = await Promise.all([
      fetch("/api/admin/promo-codes"),
      fetch("/api/admin/payouts"),
      fetch("/api/admin/analytics"),
    ]);
    if (pcRes.ok) {
      const d = await pcRes.json();
      setPromoCodes(d.promoCodes || []);
      setAffiliates(d.affiliates || []);
    }
    if (payRes.ok) {
      const d = await payRes.json();
      setSummaries(d.summaries || []);
      setPayouts(d.payouts || []);
    }
    if (anRes.ok) {
      const d = await anRes.json();
      if (d.campaigns) setCampaigns(d.campaigns);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const createPromoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/promo-codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: pCode,
        eventId: pEventId || null,
        discountType: pType,
        discountValue: pVal,
        maxUses: pMaxUses ? Number(pMaxUses) : null,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(`Promo code ${d.promoCode?.code} created!`);
      setPCode("");
      await loadData();
    } else {
      notify(d.error || "Failed to create promo code");
    }
  };

  const createAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/promo-codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "affiliate",
        eventId: aEventId || events[0]?.id,
        code: aCode,
        promoterName: aName,
        promoterPhone: aPhone,
        commissionPct: aPct,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(`Promoter link ${d.affiliate?.code} created!`);
      setACode("");
      setAName("");
      await loadData();
    } else {
      notify(d.error || "Failed to create promoter link");
    }
  };

  const toggleActive = async (id: string, kind: "promo" | "affiliate", isActive: boolean) => {
    const res = await fetch("/api/admin/promo-codes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, kind, isActive }),
    });
    if (res.ok) {
      notify("Status updated.");
      await loadData();
    }
  };

  const recordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = summaries.find((s) => s.eventId === payEventId);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: payEventId,
        organizerId: summary?.organizerId,
        grossKes: summary?.grossKes || payAmount,
        feeKes: summary?.feeKes || 0,
        netKes: payAmount,
        payoutPhone: payPhone,
        mpesaReference: payRef || undefined,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      notify("Payout recorded!");
      setPayEventId("");
      setPayPhone("");
      setPayAmount(0);
      setPayRef("");
      await loadData();
    } else {
      notify(d.error || "Failed to record payout");
    }
  };

  const markPayoutPaid = async (payoutId: string) => {
    const ref = prompt("Enter M-Pesa B2C / Settlement Reference:", "");
    if (!ref) return;
    const res = await fetch("/api/admin/payouts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payoutId, status: "paid", mpesaReference: ref }),
    });
    if (res.ok) {
      notify("Payout marked as settled!");
      await loadData();
    }
  };

  return (
    <div className="space-y-6">
      {campaigns && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Promo Conversions</span>
            <div className="text-xl font-extrabold mt-1 font-mono">{campaigns.promoConversions}</div>
            <div className="text-[11px] text-[var(--b)]">{formatKES(campaigns.promoRevenueKes)} net</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Discounts Redeemed</span>
            <div className="text-xl font-extrabold mt-1 font-mono">{formatKES(campaigns.totalDiscountGivenKes)}</div>
            <div className="text-[11px] text-[var(--mute)]">Across paid orders</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Affiliate Sales</span>
            <div className="text-xl font-extrabold mt-1 font-mono">{campaigns.affiliateConversions}</div>
            <div className="text-[11px] text-[var(--b)]">{formatKES(campaigns.affiliateRevenueKes)} tracked</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Checkout Recovery</span>
            <div className="text-xl font-extrabold mt-1 font-mono">{campaigns.recoverySentCount}</div>
            <div className="text-[11px] text-[var(--mute)]">Recovery nudges sent</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={subTab === "promos"}
          onClick={() => setSubTab("promos")}
          className={`chip !text-xs !py-1.5 !px-4 ${subTab === "promos" ? "on" : ""}`}
        >
          Promo Codes ({promoCodes.length})
        </button>
        <button
          type="button"
          aria-pressed={subTab === "affiliates"}
          onClick={() => setSubTab("affiliates")}
          className={`chip !text-xs !py-1.5 !px-4 ${subTab === "affiliates" ? "on" : ""}`}
        >
          Promoters &amp; Affiliates ({affiliates.length})
        </button>
        <button
          type="button"
          aria-pressed={subTab === "payouts"}
          onClick={() => setSubTab("payouts")}
          className={`chip !text-xs !py-1.5 !px-4 ${subTab === "payouts" ? "on" : ""}`}
        >
          Organizer Payouts ({summaries.length})
        </button>
      </div>

      {subTab === "promos" && (
        <div className="space-y-6">
          <form onSubmit={createPromoCode} className="panel !p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Code</label>
              <input
                required
                placeholder="NAIROBI20"
                value={pCode}
                onChange={(e) => setPCode(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Event Scope</label>
              <select value={pEventId} onChange={(e) => setPEventId(e.target.value)}>
                <option value="">All Events (Site-Wide)</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Type</label>
              <select value={pType} onChange={(e) => setPType(e.target.value as "percent" | "fixed_kes")}>
                <option value="percent">% Off</option>
                <option value="fixed_kes">Fixed KES Off</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Value &amp; Max Uses</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={pVal}
                  onChange={(e) => setPVal(Number(e.target.value) || 1)}
                />
                <input
                  type="number"
                  min={1}
                  placeholder="∞"
                  value={pMaxUses}
                  onChange={(e) => setPMaxUses(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="btn text-xs font-bold">
              + Create Code
            </button>
          </form>

          <div className="panel !p-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Scope</th>
                  <th className="py-2.5 px-3">Discount</th>
                  <th className="py-2.5 px-3">Uses</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]/50">
                {promoCodes.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-3 font-mono font-bold">{p.code}</td>
                    <td className="py-3 px-3 text-[var(--mute)]">
                      {p.events?.title || "All Events"}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#16a34a]">
                      {p.discount_type === "percent"
                        ? `${p.discount_value}% OFF`
                        : `${formatKES(p.discount_value)} OFF`}
                    </td>
                    <td className="py-3 px-3">
                      {p.used_count} / {p.max_uses ?? "∞"}
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        aria-pressed={p.is_active}
                        onClick={() => toggleActive(p.id, "promo", !p.is_active)}
                        className={`chip !min-h-0 !py-1 !px-2.5 !text-[10px] font-bold ${
                          p.is_active ? "on" : ""
                        }`}
                      >
                        {p.is_active ? "Active" : "Paused"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "affiliates" && (
        <div className="space-y-6">
          <form onSubmit={createAffiliate} className="panel !p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Event</label>
              <select value={aEventId} onChange={(e) => setAEventId(e.target.value)}>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Ref Code</label>
              <input
                required
                placeholder="DJMO"
                value={aCode}
                onChange={(e) => setACode(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Promoter Name</label>
              <input
                required
                placeholder="DJ Mo / Influencer"
                value={aName}
                onChange={(e) => setAName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">Commission %</label>
              <input
                type="number"
                min={1}
                max={40}
                value={aPct}
                onChange={(e) => setAPct(Number(e.target.value) || 10)}
              />
            </div>
            <button type="submit" className="btn text-xs font-bold">
              + Add Promoter Link
            </button>
          </form>

          <div className="panel !p-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2.5 px-3">Promoter</th>
                  <th className="py-2.5 px-3">Event</th>
                  <th className="py-2.5 px-3">Share Link</th>
                  <th className="py-2.5 px-3">Sales / Revenue</th>
                  <th className="py-2.5 px-3">Est. Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]/50">
                {affiliates.map((a) => {
                  const comm = Math.round((a.revenue_kes * a.commission_pct) / 100);
                  return (
                    <tr key={a.id}>
                      <td className="py-3 px-3 font-semibold">
                        {a.promoter_name || a.code}{" "}
                        <span className="font-mono text-[10px] text-[var(--mute)]">({a.code})</span>
                      </td>
                      <td className="py-3 px-3">{a.events?.title || "Event"}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#16a34a]">
                        /events/{a.events?.id || ""} ?ref={a.code}
                      </td>
                      <td className="py-3 px-3">
                        {a.uses_count} orders • {formatKES(a.revenue_kes)}
                      </td>
                      <td className="py-3 px-3 font-bold">
                        {formatKES(comm)} ({a.commission_pct}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "payouts" && (
        <div className="space-y-6">
          <div className="panel !p-4 overflow-x-auto">
            <h3 className="text-sm font-bold mb-3" style={{ fontFamily: "Syne" }}>
              Event Revenue &amp; Organizer Balances
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Gross M-Pesa</th>
                  <th className="py-2 px-3">Platform Fee</th>
                  <th className="py-2 px-3">Paid Out</th>
                  <th className="py-2 px-3">Net Balance Due</th>
                  <th className="py-2 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]/50">
                {summaries.map((s) => (
                  <tr key={s.eventId}>
                    <td className="py-2.5 px-3 font-semibold">{s.eventTitle}</td>
                    <td className="py-2.5 px-3">{formatKES(s.grossKes)}</td>
                    <td className="py-2.5 px-3 text-[var(--mute)]">{formatKES(s.feeKes)}</td>
                    <td className="py-2.5 px-3 text-emerald-400">{formatKES(s.paidOutKes)}</td>
                    <td className="py-2.5 px-3 font-bold">{formatKES(s.netBalanceKes)}</td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setPayEventId(s.eventId);
                          setPayAmount(s.netBalanceKes);
                        }}
                        className="btn ghost text-[10px] !py-1 !px-2.5"
                      >
                        Settle →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {payEventId && (
            <form onSubmit={recordPayout} className="panel !p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Organizer M-Pesa Phone</label>
                <input
                  required
                  placeholder="Phone"
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Net Payout (KES)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">M-Pesa B2C Ref (optional)</label>
                <input
                  placeholder="Receipt (optional)"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value.toUpperCase())}
                  className="font-mono"
                />
              </div>
              <button type="submit" className="btn text-xs font-bold">
                Record Settlement
              </button>
            </form>
          )}

          <div className="panel !p-4 overflow-x-auto">
            <h3 className="text-sm font-bold mb-3" style={{ fontFamily: "Syne" }}>
              Settlement History
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Phone</th>
                  <th className="py-2 px-3">Net KES</th>
                  <th className="py-2 px-3">Ref</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]/50">
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-3 text-[var(--mute)]">
                      {new Date(p.created_at).toLocaleDateString("en-KE")}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{p.events?.title || p.event_id}</td>
                    <td className="py-2.5 px-3 font-mono">{p.payout_phone}</td>
                    <td className="py-2.5 px-3 font-bold">{formatKES(p.net_kes)}</td>
                    <td className="py-2.5 px-3 font-mono">{p.mpesa_reference || "—"}</td>
                    <td className="py-2.5 px-3 uppercase font-bold">{p.status}</td>
                    <td className="py-2.5 px-3">
                      {p.status !== "paid" && (
                        <button
                          type="button"
                          onClick={() => markPayoutPaid(p.id)}
                          className="btn ghost text-[10px] !py-1 !px-2"
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
