"use client";

import { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import { formatKES } from "@/lib/format";

interface RecoveredTicket {
  code: string;
  accessToken?: string;
  status: string;
  eventTitle: string;
  venue: string;
  startsAt: string;
  tierName: string;
  priceKes: number;
  receipt: string;
}

export default function MyTicketsPage() {
  const [lookupMode, setLookupMode] = useState<"mpesa" | "email">("mpesa");
  const [phone, setPhone] = useState("");
  const [receipt, setReceipt] = useState("");
  const [email, setEmail] = useState("");
  const [orderId, setOrderId] = useState("");
  const [orderUrl, setOrderUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tickets, setTickets] = useState<RecoveredTicket[] | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setTickets(null);
    setOrderUrl("");

    try {
      const payload =
        lookupMode === "mpesa" ? { phone, receipt } : { email, orderId };
      const res = await fetch("/api/my-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not find matching tickets.");
      }
      setTickets(data.tickets || []);
      if (data.orderUrl) setOrderUrl(data.orderUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="pt-28 pb-20 min-h-screen px-4 sm:px-6 max-w-xl mx-auto">
        <div className="mb-4">
          <BackButton fallbackHref="/" label="Back" />
        </div>
        <div className="panel !p-6 sm:!p-8 overflow-hidden relative">
          <div className="kenya-ribbon absolute top-0 left-0 right-0" />
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink)] bg-white/5 border border-[var(--line)] px-3 py-1 rounded-full mb-3 mt-2">
            Pass Lookup
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold mb-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            Find Your Tickets
          </h1>
          <p className="text-sm text-[var(--mute)] mb-6">
            Enter your M-Pesa phone number and confirmation code, or your email and order ID, to retrieve your tickets.
          </p>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[var(--surface)] border border-[var(--line)] mb-5">
            <button
              type="button"
              onClick={() => {
                setLookupMode("mpesa");
                setError("");
              }}
              className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
                lookupMode === "mpesa"
                  ? "bg-[var(--btn-bg)] text-[var(--btn-ink)]"
                  : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
              }`}
            >
              M-Pesa Phone &amp; Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                setLookupMode("email");
                setError("");
              }}
              className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
                lookupMode === "email"
                  ? "bg-[var(--btn-bg)] text-[var(--btn-ink)]"
                  : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
              }`}
            >
              Email &amp; Order ID
            </button>
          </div>

          <form onSubmit={handleLookup} className="space-y-4">
            {lookupMode === "mpesa" ? (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                    M-Pesa Phone Number
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="0712 345 678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                    M-Pesa Receipt / Free Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SG758291KE"
                    value={receipt}
                    onChange={(e) => setReceipt(e.target.value.toUpperCase())}
                    className="font-mono uppercase"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                    Checkout Email Address
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                    Order ID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="UUID from your confirmation email"
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-gradient w-full justify-center py-3 text-sm"
            >
              {loading ? "Checking M-Pesa records…" : "Find My Passes"}
            </button>
          </form>

          {tickets && (
            <div className="mt-6 pt-6 border-t border-[var(--line)] space-y-3">
              {orderUrl && (
                <Link
                  href={orderUrl}
                  className="btn-secondary w-full justify-center text-xs"
                >
                  Open Full Order Hub &amp; PDFs →
                </Link>
              )}
              {tickets.length === 0 ? (
                <p className="text-xs text-[var(--mute)] text-center">
                  No tickets found for that receipt.
                </p>
              ) : (
                tickets.map((t) => (
                  <div
                    key={t.code}
                    className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-sm">{t.eventTitle}</div>
                      <div className="text-xs text-[var(--mute)]">
                        {t.tierName} • {t.venue} • {t.startsAt}
                      </div>
                      <div className="text-xs font-mono text-emerald-400 mt-1">
                        {t.code} ({t.status.toUpperCase()}) • {formatKES(t.priceKes)}
                      </div>
                    </div>
                    <Link
                      href={`/tickets/${t.code}${t.accessToken ? `?t=${encodeURIComponent(t.accessToken)}` : ""}`}
                      className="btn text-xs whitespace-nowrap"
                    >
                      Open QR Pass →
                    </Link>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
