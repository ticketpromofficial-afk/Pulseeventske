"use client";

import { useState } from "react";
import { Check, ExternalLink, Repeat, Wallet, XCircle } from "lucide-react";
import { formatKES } from "@/lib/format";
import { sanitizeUrl } from "@/lib/sanitize";

export interface AdminResaleListing {
  id: string;
  ticket_source: "ticketprom" | "external";
  ticket_id?: string | null;
  event_id?: string | null;
  external_platform?: string | null;
  external_event_title?: string | null;
  external_event_date?: string | null;
  external_venue?: string | null;
  external_tier_name?: string | null;
  external_ticket_ref?: string | null;
  proof_url?: string | null;
  seller_name?: string | null;
  seller_phone: string;
  seller_payout_phone: string;
  seller_email?: string | null;
  original_price_kes: number;
  asking_price_kes: number;
  seller_fee_kes: number;
  buyer_fee_kes: number;
  seller_net_kes: number;
  buyer_total_kes: number;
  status: string;
  payout_status: string;
  payout_reference?: string | null;
  admin_notes?: string | null;
  created_at: string;
  events?: { title?: string; venue?: string } | Array<{ title?: string; venue?: string }> | null;
  ticket_tiers?: { name?: string } | Array<{ name?: string }> | null;
}

export default function AdminResaleTab({
  listings,
  onRefresh,
  notify,
}: {
  listings: AdminResaleListing[];
  onRefresh: () => void;
  notify: (msg: string) => void;
}) {
  const [busyId, setBusyId] = useState("");
  const [mpesaRefs, setMpesaRefs] = useState<Record<string, string>>({});

  const runAction = async (
    id: string,
    action: "approve_buyback" | "publish_inventory" | "mark_payout_paid" | "reject",
    extra?: { payoutReference?: string; notes?: string }
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/resale", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Action failed.");
      }
      notify(`Resale listing updated (${action.replace(/_/g, " ")})`);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update resale listing.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="panel !p-4">
          <div className="text-[11px] uppercase text-[var(--mute)]">Total Intake</div>
          <div className="text-xl font-extrabold">{listings.length}</div>
        </div>
        <div className="panel !p-4">
          <div className="text-[11px] uppercase text-[var(--mute)]">Pending Review</div>
          <div className="text-xl font-extrabold text-amber-400">
            {listings.filter((l) => l.status === "pending_review").length}
          </div>
        </div>
        <div className="panel !p-4">
          <div className="text-[11px] uppercase text-[var(--mute)]">Live Verified Inventory</div>
          <div className="text-xl font-extrabold text-emerald-400">
            {listings.filter((l) => l.status === "active").length}
          </div>
        </div>
        <div className="panel !p-4">
          <div className="text-[11px] uppercase text-[var(--mute)]">Payouts Pending</div>
          <div className="text-xl font-extrabold">
            {
              listings.filter(
                (l) =>
                  (l.status === "approved_buyback" || l.status === "sold") &&
                  l.payout_status !== "paid"
              ).length
            }
          </div>
        </div>
      </div>

      {listings.length === 0 ? (
        <div className="panel !p-8 text-center text-sm text-[var(--mute)]">
          No fan ticket sell or buyback submissions yet.
        </div>
      ) : (
        <div className="space-y-3">
          {listings.map((item) => {
            const evObj = Array.isArray(item.events) ? item.events[0] : item.events;
            const tierObj = Array.isArray(item.ticket_tiers)
              ? item.ticket_tiers[0]
              : item.ticket_tiers;
            const title =
              evObj?.title || item.external_event_title || "Resale Submission";
            const tierName =
              tierObj?.name || item.external_tier_name || "General Admission";
            const safeProof = sanitizeUrl(item.proof_url);

            return (
              <div
                key={item.id}
                className="panel !p-4 sm:!p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/10 border border-[var(--line)]">
                      {item.ticket_source === "ticketprom"
                        ? "TicketProm"
                        : item.external_platform || "External"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-400">
                      {item.status.replace(/_/g, " ")}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-300">
                      Payout: {item.payout_status}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-[var(--ink)]">
                    {title} • {tierName}
                  </div>
                  <div className="text-xs text-[var(--mute)]">
                    Seller: {item.seller_name || "Fan"} • Payout M-Pesa:{" "}
                    <b className="font-mono text-[var(--ink)]">{item.seller_payout_phone}</b>
                    {item.external_ticket_ref ? ` • Ref: ${item.external_ticket_ref}` : ""}
                  </div>
                  <div className="text-xs text-[var(--mute)]">
                    Face Value: {formatKES(item.original_price_kes)} • Asking:{" "}
                    <b className="text-[var(--ink)]">{formatKES(item.asking_price_kes)}</b> • Net
                    Payout (95%):{" "}
                    <b className="text-emerald-400">{formatKES(item.seller_net_kes)}</b> • Buyer
                    Price (105%):{" "}
                    <b className="text-[var(--ink)]">{formatKES(item.buyer_total_kes)}</b>
                  </div>
                  {item.payout_reference && (
                    <div className="text-[11px] font-mono text-emerald-400">
                      Payout Ref: {item.payout_reference}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {safeProof && (
                    <a
                      href={safeProof}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary !py-1.5 !px-3 text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Proof
                    </a>
                  )}
                  {item.status === "pending_review" && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => runAction(item.id, "approve_buyback")}
                        className="btn-primary !py-1.5 !px-3 text-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve Buyback
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => runAction(item.id, "publish_inventory")}
                        className="btn-gradient !py-1.5 !px-3 text-xs"
                      >
                        <Repeat className="w-3.5 h-3.5" />
                        Publish Inventory
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => runAction(item.id, "reject")}
                        className="btn-secondary !py-1.5 !px-3 text-xs text-red-400"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                  {(item.status === "approved_buyback" || item.status === "sold") &&
                    item.payout_status !== "paid" && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="M-Pesa Ref"
                          value={mpesaRefs[item.id] || ""}
                          onChange={(e) =>
                            setMpesaRefs((prev) => ({
                              ...prev,
                              [item.id]: e.target.value.toUpperCase(),
                            }))
                          }
                          className="!w-32 !py-1.5 !px-2.5 text-xs font-mono uppercase"
                        />
                        <button
                          type="button"
                          disabled={busyId === item.id || !(mpesaRefs[item.id] || "").trim()}
                          onClick={() =>
                            runAction(item.id, "mark_payout_paid", {
                              payoutReference: mpesaRefs[item.id],
                            })
                          }
                          className="btn-gradient !py-1.5 !px-3 text-xs"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Mark Paid
                        </button>
                      </div>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
