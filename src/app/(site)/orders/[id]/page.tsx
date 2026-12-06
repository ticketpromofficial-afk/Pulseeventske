"use client";

import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, Download, ExternalLink, Mail, Share2, Ticket as TicketIcon, Video } from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import { formatKES } from "@/lib/format";
import { sanitizeUrl } from "@/lib/sanitize";
import { downloadTicketPdf } from "@/lib/pdf-ticket";

interface OrderTicket {
  code: string;
  hash: string;
  accessToken: string;
  status: "valid" | "used" | "void";
  usedAt?: string | null;
  scansUsed: number;
  maxScans: number;
  attendeeName?: string | null;
  seatLabel?: string | null;
  tierName: string;
  priceKes: number;
}

interface OrderDetails {
  id: string;
  status: string;
  quantity: number;
  amountKes: number;
  discountKes: number;
  serviceFeeKes: number;
  promoCode?: string | null;
  mpesaReceipt?: string | null;
  phoneMasked: string;
  buyerName?: string | null;
  buyerEmail?: string | null;
  createdAt: string;
  event?: {
    id: string;
    slug: string;
    title: string;
    venue: string;
    county: string;
    startsAtFormatted: string;
    eventFormat: string;
    streamUrl?: string | null;
    gateInstructions?: string | null;
  } | null;
  tickets: OrderTicket[];
}

function OrderHubContent({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState("");

  useEffect(() => {
    let active = true;
    const url = token
      ? `/api/orders/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`
      : `/api/orders/${encodeURIComponent(id)}`;

    fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Order not found or access denied.");
        }
        return data.order as OrderDetails;
      })
      .then((ord) => {
        if (active) {
          setOrder(ord);
          setEmailInput(ord.buyerEmail || "");
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load order.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, token]);

  const handleDownloadAllPdf = async () => {
    if (!order || order.tickets.length === 0) return;
    setDownloadingAll(true);
    try {
      await downloadTicketPdf(
        order.tickets.map((t) => ({
          code: t.code,
          hash: t.hash,
          eventTitle: order.event?.title || "TicketProm Event",
          venue: order.event?.venue || "Kenya",
          dateLabel: order.event?.startsAtFormatted || "Upcoming",
          tierName: t.tierName,
          priceLabel: t.priceKes > 0 ? formatKES(t.priceKes) : "Complimentary",
          receiptNumber: order.mpesaReceipt || "VERIFIED",
          phoneMasked: order.phoneMasked,
          attendeeName: t.attendeeName || order.buyerName,
          seatLabel: t.seatLabel,
          gateInstructions: order.event?.gateInstructions,
        })),
        `Order-${order.id.slice(0, 8)}-Passes.pdf`
      );
    } finally {
      setDownloadingAll(false);
    }
  };

  const handleSendOrderEmail = async () => {
    if (!order) return;
    setEmailSending(true);
    setEmailStatusMsg("");
    try {
      const qs = token ? `?token=${encodeURIComponent(token)}` : "";
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/resend-email${qs}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: emailInput.trim() || undefined,
            token: token || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setEmailStatusMsg(data.error || "Could not send confirmation email.");
      } else {
        setOrder((prev) =>
          prev ? { ...prev, buyerEmail: data.recipient || prev.buyerEmail } : prev
        );
        setEmailStatusMsg(
          `Confirmation email with QR passes sent to ${data.recipient}.`
        );
      }
    } catch {
      setEmailStatusMsg("Network error sending email confirmation.");
    } finally {
      setEmailSending(false);
    }
  };

  const safeStreamUrl = order?.event?.streamUrl
    ? sanitizeUrl(order.event.streamUrl)
    : null;

  return (
    <>
      <Navbar />
      <main className="pt-24 sm:pt-28 pb-20 min-h-screen px-4 sm:px-6 max-w-2xl mx-auto bg-[var(--bg)] text-[var(--ink)]">
        <div className="mb-4 flex items-center justify-between">
          <BackButton fallbackHref="/my-tickets" label="Back" />
          <span className="text-xs font-semibold text-[var(--b)]">
            Order Summary
          </span>
        </div>

        {loading ? (
          <div className="panel p-10 text-center text-sm text-[var(--mute)]">
            Loading your order details…
          </div>
        ) : error || !order ? (
          <div className="panel p-8 text-center space-y-4">
            <h1
              className="text-xl font-extrabold"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              Order Access Restricted
            </h1>
            <p className="text-xs text-[var(--mute)]">{error}</p>
            <Link href="/my-tickets" className="btn-primary text-xs">
              Recover Passes in My Tickets →
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="panel !p-6 relative overflow-hidden">
              <div className="kenya-ribbon absolute top-0 left-0 right-0" />
              <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--b)] mb-1">
                    <Check className="w-3.5 h-3.5" /> Order {order.status.toUpperCase()}
                  </span>
                  <h1
                    className="text-2xl font-extrabold"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {order.event?.title || "TicketProm Event"}
                  </h1>
                  <p className="text-xs text-[var(--mute)] mt-1">
                    {order.event?.startsAtFormatted} • {order.event?.venue}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase text-[var(--mute)]">Total Paid</div>
                  <div
                    className="text-xl font-extrabold"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {order.amountKes > 0 ? formatKES(order.amountKes) : "Free"}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-5 pt-4 border-t border-[var(--line)] text-xs">
                <div>
                  <span className="text-[var(--mute)] block text-[10px] uppercase">Order Ref</span>
                  <b className="font-mono">{order.id.slice(0, 12)}…</b>
                </div>
                <div>
                  <span className="text-[var(--mute)] block text-[10px] uppercase">Receipt</span>
                  <b className="font-mono text-[var(--b)]">
                    {order.mpesaReceipt || "PENDING"}
                  </b>
                </div>
                <div>
                  <span className="text-[var(--mute)] block text-[10px] uppercase">Phone</span>
                  <b className="font-mono">{order.phoneMasked}</b>
                </div>
              </div>

              {order.status === "paid" && (
                <div className="mt-4 pt-4 border-t border-[var(--line)] space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--mute)] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[var(--b)]" /> Email Confirmation &amp; QR Copy
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      className="flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSendOrderEmail}
                      disabled={emailSending}
                      className="btn-secondary text-xs whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {emailSending
                        ? "Sending…"
                        : order.buyerEmail
                        ? "Resend Confirmation Email"
                        : "Send Confirmation Email"}
                    </button>
                  </div>
                  {emailStatusMsg && (
                    <p className="text-xs text-[var(--b)] font-medium">
                      {emailStatusMsg}
                    </p>
                  )}
                </div>
              )}

              {safeStreamUrl && (
                <div className="mt-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <div className="font-bold text-[var(--ink)] flex items-center gap-1.5">
                      <Video className="w-4 h-4 text-[var(--b)]" /> Online Event Access
                    </div>
                    <p className="text-[var(--mute)] mt-0.5">
                      Your paid pass unlocks the live stream / virtual room.
                    </p>
                  </div>
                  <a
                    href={safeStreamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary text-xs whitespace-nowrap"
                  >
                    Join Stream <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>

            <div className="panel !p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="text-lg font-extrabold flex items-center gap-2"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  <TicketIcon className="w-4 h-4 text-[var(--a)]" />
                  Issued Passes ({order.tickets.length})
                </h2>
                {order.tickets.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadAllPdf}
                    disabled={downloadingAll}
                    className="btn-gradient text-xs !py-2 !px-4"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingAll ? "Generating PDF…" : "Download All Passes (PDF)"}
                  </button>
                )}
              </div>

              {order.tickets.length === 0 ? (
                <p className="text-xs text-[var(--mute)]">
                  No tickets issued for this order yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {order.tickets.map((t, idx) => {
                    const origin =
                      typeof window !== "undefined"
                        ? window.location.origin
                        : "https://ticketprom.co.ke";
                    const passShareUrl = `${origin}/tickets/${t.code}?t=${encodeURIComponent(
                      t.accessToken
                    )}`;
                    const waPassText = encodeURIComponent(
                      `Here is your TicketProm pass for ${
                        order.event?.title || "the event"
                      } (${t.tierName}): ${passShareUrl}`
                    );
                    return (
                      <div
                        key={t.code}
                        className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[var(--mute)]">
                              #{idx + 1}
                            </span>
                            <span className="font-mono font-extrabold text-sm text-[var(--ink)]">
                              {t.code}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                t.status === "valid"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                                  : t.status === "used"
                                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                  : "bg-red-500/15 text-red-600 dark:text-red-300"
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--mute)]">
                            {t.tierName}
                            {t.seatLabel ? ` • Seat ${t.seatLabel}` : ""}
                            {t.maxScans > 1 ? ` • Scans: ${t.scansUsed}/${t.maxScans}` : ""}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {order.tickets.length > 1 && t.status === "valid" && (
                            <a
                              href={`https://wa.me/?text=${waPassText}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary text-xs whitespace-nowrap"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              Send to Friend
                            </a>
                          )}
                          <Link
                            href={`/tickets/${t.code}?t=${encodeURIComponent(t.accessToken)}`}
                            className="btn-primary text-xs whitespace-nowrap"
                          >
                            Open QR &amp; PDF →
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}

export default function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <main className="pt-28 pb-20 min-h-screen px-4 flex items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
          <div className="panel p-8 text-sm text-[var(--mute)]">
            Loading order…
          </div>
        </main>
      }
    >
      <OrderHubContent id={id} />
    </Suspense>
  );
}
