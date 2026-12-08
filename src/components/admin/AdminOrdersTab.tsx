"use client";

import { useState } from "react";
import { formatKES } from "@/lib/format";

export interface AdminOrder {
  id: string;
  order_type: "ticket" | "promotion";
  amount_kes: number;
  quantity: number;
  phone: string;
  buyer_name?: string | null;
  buyer_email?: string | null;
  status: string;
  checkout_request_id?: string | null;
  mpesa_receipt?: string | null;
  created_at: string;
  events?: { title?: string } | null;
  ticket_tiers?: { name?: string } | null;
  payment_events?: Array<{ id: number; received_at: string; payload: unknown }>;
}

export default function AdminOrdersTab({
  orders,
  onRefresh,
  notify,
}: {
  orders: AdminOrder[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [inspectOrder, setInspectOrder] = useState<AdminOrder | null>(null);
  const [resendingOrderId, setResendingOrderId] = useState<string | null>(null);

  const handleResendEmail = async (o: AdminOrder) => {
    const emailPrompt = prompt(
      "Confirm recipient email address for ticket confirmation:",
      o.buyer_email || ""
    );
    if (emailPrompt === null) return;
    setResendingOrderId(o.id);
    try {
      const res = await fetch(`/api/orders/${o.id}/resend-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailPrompt.trim() || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(`Ticket confirmation email sent to ${data.recipient}.`);
        await onRefresh();
      } else {
        notify(data.error || "Failed to send confirmation email.");
      }
    } finally {
      setResendingOrderId(null);
    }
  };

  const filtered = orders.filter((o) => {
    const matchStatus = statusFilter === "all" || o.status === statusFilter;
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      o.phone.toLowerCase().includes(q) ||
      (o.mpesa_receipt || "").toLowerCase().includes(q) ||
      (o.checkout_request_id || "").toLowerCase().includes(q) ||
      (o.events?.title || "").toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const handleAction = async (
    id: string,
    action: "reconcile" | "refund" | "expire"
  ) => {
    let receiptNumber: string | undefined;
    let refundReason: string | undefined;
    let refundReference: string | undefined;
    if (action === "reconcile") {
      const input = prompt("Enter M-Pesa Receipt Number (leave blank to auto-generate):", "");
      if (input === null) return;
      receiptNumber = input || undefined;
    } else if (action === "refund") {
      const reason = prompt("Refund reason (will void tickets & restore tier capacity):", "Customer requested refund");
      if (reason === null) return;
      const ref = prompt("M-Pesa Reversal / B2C Ref (optional):", "");
      if (ref === null) return;
      refundReason = reason || undefined;
      refundReference = ref || undefined;
    } else if (!confirm(`Confirm action "${action}" on order?`)) {
      return;
    }

    const res = await fetch(`/api/admin/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        receiptNumber,
        refundReason,
        refundReference,
        restoreInventory: true,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      notify(`Order updated (${action}).`);
      await onRefresh();
    } else {
      notify(data.error || "Action failed");
    }
  };

  const exportCsv = () => {
    const headers = ["Order ID", "Type", "Event", "Tier", "Phone", "Qty", "Amount KES", "Receipt", "Status", "Created"];
    const rows = filtered.map((o) => [
      o.id,
      o.order_type,
      `"${o.events?.title || ""}"`,
      `"${o.ticket_tiers?.name || ""}"`,
      o.phone,
      o.quantity,
      o.amount_kes,
      o.mpesa_receipt || "",
      o.status,
      o.created_at,
    ]);
    const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const a = document.createElement("a");
    a.href = encodeURI(csv);
    a.download = `pulse_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["all", "paid", "pending", "failed", "expired", "refunded", "overbooked_refund_due"].map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
              className={`chip !text-xs !py-1.5 !px-3 ${
                statusFilter === st ? "on" : ""
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            placeholder="Search phone, receipt, event…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="!py-1.5 !text-xs max-w-xs"
          />
          <button type="button" onClick={exportCsv} className="btn ghost text-xs whitespace-nowrap">
            Export CSV
          </button>
        </div>
      </div>

      <div className="panel !p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--mute)]">
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Type / Event</th>
              <th className="py-2.5 px-3">Phone</th>
              <th className="py-2.5 px-3">Amount</th>
              <th className="py-2.5 px-3">M-Pesa Receipt</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]/50">
            {filtered.map((o) => (
              <tr key={o.id} className="hover:bg-white/[0.02]">
                <td className="py-3 px-3 whitespace-nowrap text-[var(--mute)]">
                  {new Date(o.created_at).toLocaleString("en-KE", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="py-3 px-3">
                  <div className="font-semibold">{o.events?.title || "Event"}</div>
                  <div className="text-[10px] text-[var(--mute)]">
                    {o.order_type === "promotion"
                      ? "Promotion Package"
                      : `${o.ticket_tiers?.name || "Pass"} × ${o.quantity}`}
                  </div>
                </td>
                <td className="py-3 px-3 font-mono">{o.phone}</td>
                <td className="py-3 px-3 font-bold">{formatKES(o.amount_kes)}</td>
                <td className="py-3 px-3 font-mono text-[var(--a)]">
                  {o.mpesa_receipt || "—"}
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      o.status === "paid"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : o.status === "pending"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-red-500/20 text-red-300"
                    }`}
                  >
                    {o.status}
                  </span>
                </td>
                <td className="py-3 px-3">
                  <div className="flex flex-wrap gap-1.5">
                    {o.status === "pending" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAction(o.id, "reconcile")}
                          className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(o.id, "expire")}
                          className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                        >
                          Expire
                        </button>
                      </>
                    )}
                    {o.status === "paid" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleResendEmail(o)}
                          disabled={resendingOrderId === o.id}
                          className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                        >
                          {resendingOrderId === o.id ? "Emailing…" : "Resend Email"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(o.id, "refund")}
                          className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                        >
                          Refund &amp; Void
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setInspectOrder(o)}
                      className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                    >
                      Daraja Log ({o.payment_events?.length || 0})
                    </button>
                    {o.status !== "paid" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete ${o.status} order (${formatKES(o.amount_kes)})?`)) {
                            return;
                          }
                          const res = await fetch(
                            `/api/admin/orders?id=${encodeURIComponent(o.id)}`,
                            { method: "DELETE" }
                          );
                          const data = await res.json().catch(() => ({}));
                          if (res.ok) {
                            notify("Order removed.");
                            await onRefresh();
                          } else {
                            notify(data.error || "Failed to remove order.");
                          }
                        }}
                        className="btn ghost !min-h-0 !py-1 !px-2.5 !text-[10px]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="text-center text-xs text-[var(--mute)] py-6">No orders found.</p>
        )}
      </div>

      {inspectOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="panel !p-6 max-w-2xl w-full bg-[var(--card)] space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-base">
                Daraja Callbacks — {inspectOrder.checkout_request_id || inspectOrder.id}
              </h4>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="btn ghost text-xs !py-1 !px-3"
              >
                Close
              </button>
            </div>
            {inspectOrder.payment_events && inspectOrder.payment_events.length > 0 ? (
              inspectOrder.payment_events.map((pe) => (
                <pre
                  key={pe.id}
                  className="p-3 rounded-xl bg-black/60 border border-[var(--line)] text-[11px] overflow-x-auto text-emerald-300"
                >
                  {JSON.stringify(pe.payload, null, 2)}
                </pre>
              ))
            ) : (
              <p className="text-xs text-[var(--mute)]">
                No raw Safaricom callbacks logged for this order yet.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
