"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Check,
  Minus,
  Plus,
  Bell,
  Clock,
  Flame,
  Share2,
  Copy,
  Calendar,
  Sparkles,
  Smartphone,
  Gift,
  X,
} from "lucide-react";
import { formatKES } from "@/lib/format";
import { validateEmail, validatePersonName, validatePhone } from "@/lib/form-validation";
import type { PublicEvent, PublicTier } from "@/lib/events-data";
import {
  computeCheckoutTotals,
  computeTierUrgency,
  getGroupDiscountNudge,
} from "@/lib/ticket-engine";

const MPESA_TILL_NUMBER = "4775224";

function formatCountdown(targetIso: string, nowMs: number): string | null {
  const targetMs = new Date(targetIso).getTime();
  if (isNaN(targetMs) || targetMs <= nowMs) return null;
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

export default function EventCheckoutClient({
  event,
  salesClosed = false,
}: {
  event: PublicEvent;
  salesClosed?: boolean;
}) {
  const tiers: PublicTier[] = useMemo(
    () =>
      event.tiers && event.tiers.length > 0
        ? event.tiers
        : [{ n: "General Admission", p: 1000, l: 100 }],
    [event.tiers]
  );

  // Multi-tier cart starts empty so the checkout form stays hidden until the buyer selects or adds passes
  const [cart, setCart] = useState<Record<string, number>>({});

  // Sold-out waitlist target tier index
  const [waitlistTierIdx, setWaitlistTierIdx] = useState<number | null>(() =>
    tiers.every((t) => t.l <= 0) ? 0 : null
  );

  const [phone, setPhone] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [isGift, setIsGift] = useState(false);
  const [giftRecipientName, setGiftRecipientName] = useState("");
  const [giftRecipientPhone, setGiftRecipientPhone] = useState("");
  const [giftRecipientEmail, setGiftRecipientEmail] = useState("");
  const [giftMessage, setGiftMessage] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountKes: number;
  } | null>(null);
  const [promoMsg, setPromoMsg] = useState("");
  const [affiliateCode, setAffiliateCode] = useState<string>("");
  const [checkoutId, setCheckoutId] = useState("");
  const [orderUrl, setOrderUrl] = useState("");
  const [canManualVerify, setCanManualVerify] = useState(false);
  const [showStkHelp, setShowStkHelp] = useState(false);
  const [verifyingManual, setVerifyingManual] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedTill, setCopiedTill] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Sold-Out Waitlist state
  const [waitPhone, setWaitPhone] = useState("");
  const [waitName, setWaitName] = useState("");
  const [waitBusy, setWaitBusy] = useState(false);
  const [waitMsg, setWaitMsg] = useState("");

  const [status, setStatus] = useState<
    "idle" | "initiating" | "awaiting_pin" | "paid" | "failed"
  >("idle");
  const [errMsg, setErrMsg] = useState("");
  const [receipt, setReceipt] = useState("");
  const [tickets, setTickets] = useState<Array<{ code: string; accessToken?: string }>>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const checkoutBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const refParam = new URLSearchParams(window.location.search).get("ref");
      if (refParam) setAffiliateCode(refParam.trim().toUpperCase());
      try {
        const savedPhone = localStorage.getItem("pulse_phone");
        if (savedPhone) setPhone(savedPhone);
      } catch {
        // ignore storage errors
      }
    }
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const showPaymentModal =
    status === "awaiting_pin" || status === "paid" || status === "failed";

  const closePaymentModal = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setStatus("idle");
    setErrMsg("");
  };

  useEffect(() => {
    if (!showPaymentModal || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (pollRef.current) clearInterval(pollRef.current);
        setStatus("idle");
        setErrMsg("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showPaymentModal]);

  const cartLines = useMemo(() => {
    return tiers
      .map((tier, idx) => {
        const key = tier.id || tier.n;
        const qty = cart[key] || 0;
        if (qty <= 0 || tier.l <= 0) return null;
        const rawLine = (tier.p || 0) * qty;
        const gMin = Number(tier.groupDiscountMinQty || 0);
        const gPct = Number(tier.groupDiscountPct || 0);
        const groupDiscount =
          gMin > 0 && gPct > 0 && qty >= gMin
            ? Math.round((rawLine * Math.min(90, gPct)) / 100)
            : 0;
        return {
          idx,
          key,
          tier,
          qty,
          rawLine,
          groupDiscount,
          netLine: Math.max(0, rawLine - groupDiscount),
          totalPasses: qty * Math.max(1, tier.ticketsPerUnit || 1),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [tiers, cart]);

  const rawSubtotalKes = cartLines.reduce((s, l) => s + l.rawLine, 0);
  const groupDiscountKes = cartLines.reduce((s, l) => s + l.groupDiscount, 0);
  const subtotalAfterGroupKes = Math.max(0, rawSubtotalKes - groupDiscountKes);
  const totalUnits = cartLines.reduce((s, l) => s + l.qty, 0);
  const totalPasses = cartLines.reduce((s, l) => s + l.totalPasses, 0);

  const promoDiscountKes = appliedPromo
    ? Math.min(subtotalAfterGroupKes, appliedPromo.discountKes)
    : 0;

  const totals = computeCheckoutTotals({
    subtotalAfterGroupKes,
    promoDiscountKes,
    serviceFeePct: event.serviceFeePct ?? 5,
    feeMode: event.feeMode ?? "pass_to_buyer",
  });

  // Pick the highest-value group discount nudge across currently selected lines
  const activeGroupNudge = useMemo(() => {
    for (const line of cartLines) {
      const nudge = getGroupDiscountNudge({
        unitPriceKes: line.tier.p,
        currentQty: line.qty,
        groupDiscountMinQty: line.tier.groupDiscountMinQty,
        groupDiscountPct: line.tier.groupDiscountPct,
        availableStock: line.tier.l,
      });
      if (nudge && nudge.remainingToUnlock <= 3) {
        return { line, nudge };
      }
    }
    return null;
  }, [cartLines]);

  const setTierQuantity = (tier: PublicTier, nextQty: number) => {
    const key = tier.id || tier.n;
    const maxAllowed = Math.min(tier.maxQuantity || 20, tier.l);
    const clamped = Math.max(0, Math.min(maxAllowed, nextQty));
    const wasEmpty = totalUnits === 0;
    setCart((prev) => {
      const next = { ...prev };
      if (clamped <= 0) {
        delete next[key];
      } else {
        const minQ = Math.max(1, tier.minQuantity || 1);
        next[key] = Math.max(minQ, clamped);
      }
      return next;
    });
    setWaitlistTierIdx(null);
    setAppliedPromo(null);
    setPromoMsg("");
    if (wasEmpty && clamped > 0) {
      requestAnimationFrame(() => {
        checkoutBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  };

  const applyPromo = async () => {
    if (!promoInput.trim() || cartLines.length === 0) return;
    setPromoMsg("");
    try {
      const primary = cartLines[0];
      const res = await fetch("/api/promos/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: promoInput,
          eventId: event.id,
          tierId: primary.tier.id,
          quantity: primary.qty,
          items: cartLines
            .filter((l) => Boolean(l.tier.id))
            .map((l) => ({ tierId: l.tier.id, quantity: l.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setAppliedPromo(null);
        setPromoMsg(data.error || "Promo code not valid.");
        return;
      }
      setAppliedPromo({ code: data.code, discountKes: data.discountKes });
      setPromoMsg(`Applied ${data.code}: -${formatKES(data.discountKes)}`);
    } catch {
      setPromoMsg("Could not validate promo code.");
    }
  };

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    const waitNameCheck = validatePersonName(waitName, { required: false, label: "Full Name" });
    if (!waitNameCheck.valid) {
      setWaitMsg(waitNameCheck.error || "Enter a valid name.");
      return;
    }
    const waitPhoneCheck = validatePhone(waitPhone, { required: true });
    if (!waitPhoneCheck.valid || !waitPhoneCheck.normalized) {
      setWaitMsg(waitPhoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    const targetTier =
      waitlistTierIdx !== null ? tiers[waitlistTierIdx] || tiers[0] : tiers[0];
    setWaitBusy(true);
    setWaitMsg("");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.id,
          tierId: targetTier?.id,
          phone: waitPhoneCheck.normalized,
          fullName: waitNameCheck.normalized || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to join waitlist.");
      setWaitMsg(data.message || "Added to waitlist.");
      setWaitPhone("");
      setWaitName("");
    } catch (err) {
      setWaitMsg(err instanceof Error ? err.message : "Failed to join waitlist.");
    } finally {
      setWaitBusy(false);
    }
  };

  const handleManualVerify = async () => {
    if (!checkoutId) return;
    setVerifyingManual(true);
    try {
      const res = await fetch("/api/orders/verify-mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRequestId: checkoutId }),
      });
      const data = await res.json();
      if (data.status === "paid") {
        if (pollRef.current) clearInterval(pollRef.current);
        setReceipt(data.mpesaReceipt || "PAID");
        setTickets(data.tickets || []);
        if (data.orderUrl) setOrderUrl(data.orderUrl);
        setStatus("paid");
      } else if (data.status === "failed") {
        if (pollRef.current) clearInterval(pollRef.current);
        setStatus("failed");
        setErrMsg(data.message || "Payment was cancelled or declined.");
      } else {
        setErrMsg(data.message || "Still waiting on Safaricom confirmation…");
      }
    } finally {
      setVerifyingManual(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) {
      setErrMsg("Select at least one ticket tier above to continue.");
      return;
    }

    const buyerNameCheck = validatePersonName(buyerName, { required: false, label: "Full Name" });
    if (!buyerNameCheck.valid) {
      setErrMsg(buyerNameCheck.error || "Enter a valid name.");
      return;
    }
    const buyerEmailCheck = validateEmail(buyerEmail, { required: true });
    if (!buyerEmailCheck.valid || !buyerEmailCheck.normalized) {
      setErrMsg(buyerEmailCheck.error || "Enter a valid email address for your QR pass.");
      return;
    }
    const phoneCheck = validatePhone(phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      setErrMsg(phoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    const cleaned = phoneCheck.normalized;

    let cleanedGiftPhone = "";
    let cleanGiftEmail = "";
    if (isGift) {
      const gNameCheck = validatePersonName(giftRecipientName, {
        required: true,
        label: "Recipient Name",
      });
      if (!gNameCheck.valid) {
        setErrMsg(gNameCheck.error || "Enter the gift recipient's full name.");
        return;
      }
      const gPhoneCheck = validatePhone(giftRecipientPhone, { required: true });
      if (!gPhoneCheck.valid || !gPhoneCheck.normalized) {
        setErrMsg(gPhoneCheck.error || "Enter a valid Kenyan mobile number for the gift recipient.");
        return;
      }
      const gEmailCheck = validateEmail(giftRecipientEmail, { required: false });
      if (!gEmailCheck.valid) {
        setErrMsg(gEmailCheck.error || "Enter a valid recipient email address.");
        return;
      }
      cleanedGiftPhone = gPhoneCheck.normalized;
      cleanGiftEmail = gEmailCheck.normalized || "";
    }

    try {
      localStorage.setItem("pulse_phone", cleaned);
    } catch {
      // ignore
    }

    setErrMsg("");
    setStatus("initiating");
    setCanManualVerify(false);
    setShowStkHelp(false);

    try {
      const primary = cartLines[0];
      const hasAllDbIds = cartLines.every((l) => Boolean(l.tier.id));
      const idemKey = `chk-${event.id}-${primary.tier.id || "t"}-${totalUnits}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({
          phone: cleaned,
          amount: totals.buyerTotalKes,
          eventId: event.id,
          tierId: primary.tier.id,
          tierName:
            cartLines.length > 1 ? `${cartLines.length} Tiers` : primary.tier.n,
          quantity: totalUnits,
          items: hasAllDbIds
            ? cartLines.map((l) => ({
                tierId: l.tier.id,
                quantity: l.qty,
              }))
            : undefined,
          buyerName: buyerNameCheck.normalized || undefined,
          buyerEmail: buyerEmailCheck.normalized,
          isGift,
          giftRecipientName: isGift ? giftRecipientName.trim() : undefined,
          giftRecipientPhone: isGift ? cleanedGiftPhone : undefined,
          giftRecipientEmail: isGift ? cleanGiftEmail || undefined : undefined,
          giftMessage: isGift ? giftMessage.trim() || undefined : undefined,
          promoCode: appliedPromo?.code,
          affiliateCode: affiliateCode || undefined,
          accountRef: "TICKETPROM",
          idempotencyKey: idemKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to send M-Pesa prompt.");
      }

      if (data.orderUrl) setOrderUrl(data.orderUrl);

      if (data.status === "paid") {
        setReceipt(data.mpesaReceipt || "CONFIRMED");
        setTickets(data.tickets || []);
        setStatus("paid");
        return;
      }

      const cId = data.checkoutRequestId;
      setCheckoutId(cId);
      setStatus("awaiting_pin");

      // Silent background 5-minute countdown anchored to wall-clock time (survives mobile tab throttling)
      const startedAtMs = Date.now();
      const parsedExpiry = data.expiresAt ? new Date(data.expiresAt).getTime() : NaN;
      const deadlineMs =
        !isNaN(parsedExpiry) && parsedExpiry > startedAtMs
          ? parsedExpiry
          : startedAtMs + 5 * 60 * 1000;
      let lastVerifyAtMs = 0;

      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        const now = Date.now();
        const elapsedMs = now - startedAtMs;
        if (elapsedMs >= 10_000) setShowStkHelp(true);
        if (elapsedMs >= 15_000) setCanManualVerify(true);

        if (now >= deadlineMs) {
          if (pollRef.current) clearInterval(pollRef.current);
          setStatus("failed");
          setErrMsg(
            "M-Pesa payment timed out after 5 minutes. If money was deducted, tap Verify M-Pesa Status below, or retry again."
          );
          return;
        }

        try {
          const sRes = await fetch(
            `/api/orders/status?checkoutRequestId=${encodeURIComponent(cId)}`
          );
          if (!sRes.ok) return;
          const sData = await sRes.json();
          if (sData.status === "paid") {
            if (pollRef.current) clearInterval(pollRef.current);
            setReceipt(sData.mpesaReceipt || "PAID");
            setTickets(sData.tickets || []);
            if (sData.orderUrl) setOrderUrl(sData.orderUrl);
            setStatus("paid");
          } else if (sData.status === "failed" || sData.status === "expired") {
            if (pollRef.current) clearInterval(pollRef.current);
            setStatus("failed");
            setErrMsg(
              sData.failureReason ||
                (sData.status === "expired"
                  ? "M-Pesa payment window timed out after 5 minutes. Please retry again."
                  : "We apologize, we were unable to process your payment. Try again.")
            );
          } else if (elapsedMs >= 20_000 && now - lastVerifyAtMs >= 12_000) {
            lastVerifyAtMs = now;
            const vRes = await fetch("/api/orders/verify-mpesa", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ checkoutRequestId: cId }),
            });
            if (vRes.ok) {
              const vData = await vRes.json();
              if (vData.status === "paid") {
                if (pollRef.current) clearInterval(pollRef.current);
                setReceipt(vData.mpesaReceipt || "PAID");
                setTickets(vData.tickets || []);
                if (vData.orderUrl) setOrderUrl(vData.orderUrl);
                setStatus("paid");
              } else if (vData.status === "failed") {
                if (pollRef.current) clearInterval(pollRef.current);
                setStatus("failed");
                setErrMsg(
                  vData.message ||
                    "We apologize, we were unable to process your payment. Try again."
                );
              }
            }
          }
        } catch {
          // continue polling until 5-minute deadline
        }
      }, 2000);
    } catch (err) {
      setStatus("failed");
      setErrMsg(
        err instanceof Error
          ? err.message
          : "We apologize, we were unable to process your payment. Try again."
      );
    }
  };

  const eventUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/events/${event.slug || event.id}${affiliateCode ? `?ref=${encodeURIComponent(affiliateCode)}` : ""}`
      : `https://ticketprom.co.ke/events/${event.slug || event.id}`;

  const crewInviteText = encodeURIComponent(
    `Just locked in my pass for ${event.title} (${event.date} at ${event.venue})! Grab yours before tiers sell out: ${eventUrl}`
  );

  const waitlistActive = waitlistTierIdx !== null;
  const activeWaitlistTier =
    waitlistTierIdx !== null ? tiers[waitlistTierIdx] || tiers[0] : null;

  const directTillWhatsappHref = `https://wa.me/13252024009?text=${encodeURIComponent(
    `Hello TicketProm, I paid ${formatKES(totals.buyerTotalKes)} via Buy Goods Till ${MPESA_TILL_NUMBER} for ${event.title}${
      phone ? ` (Phone: ${phone})` : ""
    }${checkoutId ? ` [Ref: ${checkoutId}]` : ""}. Please confirm my QR ticket.`
  )}`;

  const directTillOption = (
    <div className="mt-2.5 pt-2.5 border-t border-[var(--line)] space-y-2">
      <div className="font-bold text-[var(--ink)]">
        Or pay directly via M-Pesa Till {MPESA_TILL_NUMBER}
      </div>
      <p className="text-[var(--mute)] leading-relaxed m-0">
        Go to <b>M-Pesa → Buy Goods and Services</b>, enter Till{" "}
        <b className="font-mono text-[var(--ink)]">{MPESA_TILL_NUMBER}</b>, and pay{" "}
        <b className="text-[var(--ink)]">{formatKES(totals.buyerTotalKes)}</b>.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(MPESA_TILL_NUMBER);
            setCopiedTill(true);
            setTimeout(() => setCopiedTill(false), 2000);
          }}
          className="btn-secondary text-xs py-1.5 px-2.5"
        >
          {copiedTill ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          {copiedTill ? `Copied ${MPESA_TILL_NUMBER}` : `Copy Till ${MPESA_TILL_NUMBER}`}
        </button>
        <a
          href={directTillWhatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary text-xs py-1.5 px-2.5"
        >
          Send Till SMS on WhatsApp
        </a>
      </div>
    </div>
  );

  if (salesClosed) {
    return (
      <section className="card p-6 md:p-8 max-w-lg mx-auto text-center space-y-3">
        <h2 className="text-xl font-bold" style={{ fontFamily: "Syne" }}>
          Ticket Sales Closed
        </h2>
        <p className="text-sm text-[var(--mute)]">
          This event has ended. Already bought a ticket? Retrieve your pass anytime in{" "}
          <Link href="/my-tickets" className="underline text-[var(--ink)] font-semibold">
            My Tickets
          </Link>
          .
        </p>
        <Link href="/events" className="btn-primary text-xs">
          Browse Upcoming Events
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-10 pb-20 md:pb-0">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <h2 className="text-2xl font-bold" style={{ fontFamily: "Syne" }}>
              Select Your Passes
            </h2>
          </div>
          {totalPasses > 0 && (
            <span className="chip !text-xs !border-[var(--b)] !text-[var(--b)] font-bold">
              {totalPasses} Pass{totalPasses === 1 ? "" : "es"} Selected •{" "}
              {totals.buyerTotalKes > 0 ? formatKES(totals.buyerTotalKes) : "Free"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {tiers.map((tier, idx) => {
            const key = tier.id || tier.n;
            const qtyInCart = cart[key] || 0;
            const isSelected = qtyInCart > 0 && !waitlistActive;
            const urgency = computeTierUrgency({
              remaining: tier.l,
              capacity: tier.capacity,
              sold: tier.sold,
            });
            const soldOut = urgency.isSoldOut;
            const countdown = tier.salesEnd
              ? formatCountdown(tier.salesEnd, nowMs)
              : null;
            const badgeLabel =
              tier.badgeText ||
              (soldOut
                ? "Sold Out"
                : urgency.isLowStock
                ? `Only ${urgency.remaining} left`
                : tier.tierType === "early_bird"
                ? "Early Bird"
                : tier.groupDiscountMinQty && tier.groupDiscountPct
                ? `Save ${tier.groupDiscountPct}% for ${tier.groupDiscountMinQty}+`
                : null);

            return (
              <div
                key={key}
                onClick={() => {
                  if (soldOut) {
                    setWaitlistTierIdx(idx);
                    checkoutBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                  } else if (qtyInCart === 0) {
                    setTierQuantity(tier, Math.max(1, tier.minQuantity || 1));
                  }
                }}
                className={`card p-5 sm:p-6 flex flex-col gap-3.5 justify-between cursor-pointer transition-all relative ${
                  isSelected
                    ? "!border-[var(--ink)] ring-2 ring-[var(--b)]/30 shadow-md"
                    : "hover:border-[var(--ink)]/40"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs uppercase tracking-wider text-[var(--mute)] font-bold">
                      {tier.n}
                    </h3>
                    {badgeLabel && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                          soldOut
                            ? "bg-red-500/15 text-red-600 dark:text-red-300"
                            : urgency.isLowStock
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-emerald-500/15 text-[var(--b)]"
                        }`}
                      >
                        {badgeLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline flex-wrap gap-2">
                    <p
                      className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)]"
                      style={{ fontFamily: "Syne" }}
                    >
                      {tier.p > 0 ? formatKES(tier.p) : "Free"}
                    </p>
                  </div>

                  {countdown && !soldOut && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>Closes in {countdown}</span>
                    </div>
                  )}

                  {!soldOut && urgency.capacity > 0 && urgency.soldPct >= 45 && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-[var(--mute)] font-medium">
                        <span>{urgency.soldPct}% claimed</span>
                        <span>{urgency.remaining} left</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--bg)] overflow-hidden border border-[var(--line)]">
                        <div
                          className={`h-full rounded-full ${
                            urgency.soldPct >= 80 ? "bg-[#c8102e]" : "bg-[var(--b)]"
                          }`}
                          style={{ width: `${urgency.soldPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {(tier.ticketsPerUnit || 1) > 1 && (
                    <p className="text-[11px] font-semibold text-[var(--b)]">
                      Includes {tier.ticketsPerUnit} individual QR passes per unit
                    </p>
                  )}

                  {tier.groupDiscountMinQty && tier.groupDiscountPct ? (
                    <p className="text-[11px] font-semibold text-[var(--ink)] bg-[var(--bg)] border border-[var(--line)] rounded-lg px-2.5 py-1.5">
                      Squad Deal: Buy {tier.groupDiscountMinQty}+ for {tier.groupDiscountPct}% off
                    </p>
                  ) : null}

                  {tier.perks && tier.perks.length > 0 && (
                    <ul className="text-xs sm:text-sm text-[var(--mute)] space-y-1.5 list-none p-0 pt-1">
                      {tier.perks.map((p) => (
                        <li key={p} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-[var(--b)] shrink-0 mt-0.5" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {soldOut ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWaitlistTierIdx(idx);
                      checkoutBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    className="btn-secondary text-xs w-full justify-center"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Join Sold-Out Waitlist
                  </button>
                ) : (
                  <div
                    className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-xs font-semibold text-[var(--mute)]">
                      {qtyInCart > 0 ? `${qtyInCart} in cart` : "Add passes"}
                    </span>
                    <div className="flex items-center gap-1.5 border border-[var(--line)] rounded-full px-1.5 py-1 bg-[var(--bg)]">
                      <button
                        type="button"
                        onClick={() => setTierQuantity(tier, qtyInCart - 1)}
                        disabled={qtyInCart === 0}
                        className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface)] disabled:opacity-35 bg-transparent border-0 text-[var(--ink)] cursor-pointer"
                        aria-label={`Remove ${tier.n}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold">
                        {qtyInCart}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTierQuantity(tier, qtyInCart + 1)}
                        disabled={qtyInCart >= Math.min(tier.maxQuantity || 20, tier.l)}
                        className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface)] disabled:opacity-35 bg-transparent border-0 text-[var(--ink)] cursor-pointer"
                        aria-label={`Add ${tier.n}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      { (cartLines.length > 0 || (waitlistActive && Boolean(activeWaitlistTier)) || status !== "idle") && (
      <section ref={checkoutBoxRef}>
        <div className="card p-6 md:p-8 max-w-lg mx-auto w-full relative overflow-hidden shadow-md">
          <div className="kenya-ribbon absolute top-0 left-0 right-0" />

          {waitlistActive && activeWaitlistTier ? (
            <form onSubmit={handleJoinWaitlist} className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <Bell className="w-5 h-5 text-[var(--a)] shrink-0" />
                  <div>
                    <h3 className="text-lg font-bold" style={{ fontFamily: "Syne" }}>
                      {activeWaitlistTier.n} is Sold Out
                    </h3>
                    <p className="text-xs text-[var(--mute)]">
                      Get an instant SMS alert if unpaid holds expire or extra capacity drops.
                    </p>
                  </div>
                </div>
                {tiers.some((t) => t.l > 0) && (
                  <button
                    type="button"
                    onClick={() => setWaitlistTierIdx(null)}
                    className="text-xs underline text-[var(--mute)] bg-transparent border-0 cursor-pointer"
                  >
                    Back to checkout
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="Full Name (optional)"
                value={waitName}
                onChange={(e) => setWaitName(e.target.value)}
              />
              <input
                type="tel"
                required
                placeholder="Phone"
                value={waitPhone}
                onChange={(e) => setWaitPhone(e.target.value)}
              />
              {waitMsg && (
                <p className="text-xs text-[var(--b)] font-medium">{waitMsg}</p>
              )}
              <button
                type="submit"
                disabled={waitBusy}
                className="btn-primary w-full justify-center text-sm"
              >
                {waitBusy ? "Saving…" : "Notify Me Instantly via SMS"}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePay} className="space-y-4 pt-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold mb-1.5" style={{ fontFamily: "Syne" }}>
                    Complete Checkout
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2" aria-label="Payment methods">
                    <span className="inline-flex items-center justify-center rounded-md bg-white border border-black/10 px-2 py-0.5 h-6">
                      <Image
                        src="/brands/mpesa.svg"
                        alt="M-Pesa"
                        width={44}
                        height={20}
                        unoptimized
                        className="h-4 w-auto object-contain"
                      />
                    </span>
                    <span className="inline-flex items-center justify-center rounded-md bg-white border border-black/10 px-2 py-0.5 h-6" title="Visa (coming soon)">
                      <Image
                        src="/brands/visa.svg"
                        alt="Visa"
                        width={38}
                        height={14}
                        unoptimized
                        className="h-3.5 w-auto object-contain"
                      />
                    </span>
                    <span className="inline-flex items-center justify-center rounded-md bg-white border border-black/10 px-2 py-0.5 h-6" title="Mastercard (coming soon)">
                      <Image
                        src="/brands/mastercard.svg"
                        alt="Mastercard"
                        width={28}
                        height={18}
                        unoptimized
                        className="h-4 w-auto object-contain"
                      />
                    </span>
                    <span className="inline-flex items-center justify-center rounded-md bg-white border border-black/10 px-2 py-0.5 h-6" title="PayPal (coming soon)">
                      <Image
                        src="/brands/paypal.svg"
                        alt="PayPal"
                        width={54}
                        height={16}
                        unoptimized
                        className="h-3.5 w-auto object-contain"
                      />
                    </span>
                  </div>
                  <p className="text-xs text-[var(--mute)]">
                    {cartLines.length > 0
                      ? `${cartLines.map((l) => `${l.qty}× ${l.tier.n}`).join(" + ")}`
                      : "Select a pass tier above"}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-[var(--mute)] block">
                    Total Due
                  </span>
                  <span className="text-xl font-extrabold text-[var(--ink)]" style={{ fontFamily: "Syne" }}>
                    {totals.buyerTotalKes > 0 ? formatKES(totals.buyerTotalKes) : "Free"}
                  </span>
                </div>
              </div>

              {/* Group Discount Loss-Aversion Nudge */}
              {activeGroupNudge && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
                  <div className="text-xs text-[var(--ink)] flex items-center gap-2">
                    <Flame className="w-4 h-4 text-[var(--b)] shrink-0" />
                    <span>
                      Add <b>{activeGroupNudge.nudge.remainingToUnlock}</b> more{" "}
                      {activeGroupNudge.line.tier.n} to unlock{" "}
                      <b>{activeGroupNudge.nudge.discountPct}% Group Savings</b> (save{" "}
                      {formatKES(activeGroupNudge.nudge.estimatedSavingsKes)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTierQuantity(
                        activeGroupNudge.line.tier,
                        activeGroupNudge.nudge.minQty
                      )
                    }
                    className="btn-primary !py-1.5 !px-3 text-[11px] whitespace-nowrap"
                  >
                    + Unlock
                  </button>
                </div>
              )}

              {/* Transparent Price Breakdown */}
              {cartLines.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--mute)]">
                    <span>
                      Tickets ({totalPasses} pass{totalPasses === 1 ? "" : "es"})
                    </span>
                    <span className="font-mono text-[var(--ink)]">
                      {formatKES(rawSubtotalKes)}
                    </span>
                  </div>
                  {groupDiscountKes > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>Squad Group Discount</span>
                      <span className="font-mono">-{formatKES(groupDiscountKes)}</span>
                    </div>
                  )}
                  {promoDiscountKes > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>Promo ({appliedPromo?.code})</span>
                      <span className="font-mono">-{formatKES(promoDiscountKes)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[var(--mute)]">
                    <span>
                      {totals.feeMode === "absorb"
                        ? "Platform Fee (Covered by Organizer)"
                        : `Platform & M-Pesa Fee (${event.serviceFeePct ?? 5}%)`}
                    </span>
                    <span className="font-mono text-[var(--ink)]">
                      {totals.serviceFeeKes > 0 ? formatKES(totals.serviceFeeKes) : "KES 0"}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                    Full Name (optional)
                  </label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Full Name (optional)"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="Email Address"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* Send as a Gift Toggle */}
              <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-bold text-[var(--ink)]">
                    <Gift className="w-4 h-4 text-[var(--a)]" />
                    Send tickets as a gift
                  </span>
                  <input
                    type="checkbox"
                    checked={isGift}
                    onChange={(e) => setIsGift(e.target.checked)}
                    className="!w-4 !h-4 accent-[#006b3f]"
                  />
                </label>

                {isGift && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--line)]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required={isGift}
                        placeholder="Recipient Name"
                        value={giftRecipientName}
                        onChange={(e) => setGiftRecipientName(e.target.value)}
                      />
                      <input
                        type="tel"
                        required={isGift}
                        placeholder="Recipient Phone"
                        value={giftRecipientPhone}
                        onChange={(e) => setGiftRecipientPhone(e.target.value)}
                      />
                    </div>
                    <input
                      type="email"
                      placeholder="Recipient Email (optional)"
                      value={giftRecipientEmail}
                      onChange={(e) => setGiftRecipientEmail(e.target.value)}
                    />
                    <input
                      type="text"
                      maxLength={320}
                      placeholder="Personal gift note (optional)"
                      value={giftMessage}
                      onChange={(e) => setGiftMessage(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Promo Code (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Promo Code (optional)"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    className="font-mono uppercase"
                  />
                  <button
                    type="button"
                    onClick={applyPromo}
                    className="btn-secondary text-xs whitespace-nowrap"
                  >
                    Apply
                  </button>
                </div>
                {promoMsg && (
                  <p className="text-xs mt-1 text-[var(--b)] font-medium">{promoMsg}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Phone
                </label>
                <input
                  type="tel"
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Phone"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errMsg) setErrMsg("");
                  }}
                />
              </div>

              {errMsg && (
                <div className="text-xs text-[var(--a)] font-medium">{errMsg}</div>
              )}

              <button
                type="submit"
                disabled={status === "initiating" || cartLines.length === 0}
                className="btn-gradient w-full text-sm py-3.5 justify-center"
              >
                {status === "initiating"
                  ? "Processing…"
                  : totals.buyerTotalKes > 0
                  ? `Lock In Spot • ${formatKES(totals.buyerTotalKes)}`
                  : "Claim Free Pass Now"}
              </button>
            </form>
          )}
        </div>
      </section>
      )}

      {/* Payment Processing, Confirmation & Retry Modal */}
      {showPaymentModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="M-Pesa Payment Status"
          onClick={closePaymentModal}
        >
          <div
            className="card w-full max-w-md max-h-[90dvh] flex flex-col relative overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kenya-ribbon shrink-0" />
            <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--line)] bg-[var(--card)] shrink-0">
              <span
                className="text-xs font-bold uppercase tracking-wider text-[var(--mute)]"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {status === "paid"
                  ? "Ticket Confirmed"
                  : status === "awaiting_pin"
                  ? "M-Pesa Checkout"
                  : "Payment Retry"}
              </span>
              <button
                type="button"
                onClick={closePaymentModal}
                data-plain-btn="true"
                aria-label="Close payment window"
                className="w-9 h-9 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center cursor-pointer shrink-0 hover:border-[var(--ink)] transition-colors"
              >
                <X className="w-4 h-4 stroke-[2.25]" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto flex-1">
              {status === "paid" ? (
                <div className="text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 border-2 border-[var(--b)] text-[var(--b)] flex items-center justify-center mx-auto">
                  <Check className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-extrabold" style={{ fontFamily: "Syne" }}>
                  You’re In! Pass Confirmed
                </h3>
                <p className="text-xs text-[var(--mute)]">
                  M-Pesa Receipt: <b className="text-[var(--ink)] font-mono">{receipt}</b>
                </p>
                <div className="space-y-2">
                  {tickets.map((t) => (
                    <Link
                      key={t.code}
                      href={`/tickets/${t.code}${t.accessToken ? `?t=${encodeURIComponent(t.accessToken)}` : ""}`}
                      className="btn-gradient w-full justify-center text-sm"
                    >
                      Open QR Gate Pass ({t.code})
                    </Link>
                  ))}
                  {orderUrl && (
                    <Link
                      href={orderUrl}
                      className="btn-secondary w-full justify-center text-xs"
                    >
                      View Order Hub &amp; PDF Downloads →
                    </Link>
                  )}
                </div>

                {/* Viral WhatsApp Crew Invite Loop */}
                <div className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--line)] text-left space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)]">
                    <Sparkles className="w-4 h-4 text-[var(--b)]" />
                    Don’t pull up solo — invite your crew
                  </div>
                  <p className="text-[11px] text-[var(--mute)]">
                    Share this event in your WhatsApp group so your friends lock in passes before the price goes up.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`https://wa.me/?text=${crewInviteText}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary text-xs flex-1 justify-center"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Invite Crew on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(eventUrl).catch(() => {});
                        setCopiedShare(true);
                        setTimeout(() => setCopiedShare(false), 2000);
                      }}
                      className="btn-secondary text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedShare ? "Copied!" : "Copy Link"}
                    </button>
                    <a
                      href={`/api/events/${event.slug || event.id}/ics`}
                      className="btn-secondary text-xs"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Calendar
                    </a>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closePaymentModal}
                  className="btn-secondary text-xs w-full justify-center"
                >
                  Buy Another Pass
                </button>
              </div>
            ) : status === "awaiting_pin" ? (
              <div className="text-center space-y-4 py-1">
                <div className="mpesa-pulse-ring mx-auto" />
                <h3 className="text-xl font-extrabold" style={{ fontFamily: "Syne" }}>
                  Processing — please check your phone to authorize
                </h3>
                <p className="text-sm text-[var(--mute)]">
                  Confirm the prompt on <b className="text-[var(--ink)]">{phone}</b> for{" "}
                  <b className="text-[var(--b)]">{formatKES(totals.buyerTotalKes)}</b>.
                </p>

                {showStkHelp && (
                  <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-left text-xs space-y-1.5">
                    <div className="font-bold text-[var(--ink)] flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-[var(--a)]" />
                      Didn’t see the M-Pesa popup?
                    </div>
                    <ul className="text-[var(--mute)] space-y-1 pl-4 m-0">
                      <li>Keep your screen unlocked for 10 seconds on your Safaricom SIM.</li>
                      <li>On dual-SIM phones, open <b>SIM Toolkit → M-Pesa</b> if prompted.</li>
                      <li>If you already received the M-Pesa SMS, tap Verify below.</li>
                    </ul>
                    {directTillOption}
                  </div>
                )}

                {errMsg && <p className="text-xs text-[var(--a)]">{errMsg}</p>}
                {canManualVerify && (
                  <button
                    type="button"
                    onClick={handleManualVerify}
                    disabled={verifyingManual}
                    className="btn-secondary text-xs w-full justify-center"
                  >
                    {verifyingManual
                      ? "Checking Safaricom…"
                      : "Already paid? Verify M-Pesa Status"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePaymentModal}
                  className="text-xs underline text-[var(--mute)] bg-transparent border-0 cursor-pointer"
                >
                  Cancel &amp; change phone number
                </button>
              </div>
            ) : (
              <form onSubmit={handlePay} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-semibold">
                  {errMsg || "We apologize, we were unable to process your payment. Try again."}
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    required
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn-gradient w-full text-sm py-3.5 justify-center"
                >
                  Retry Again • {formatKES(totals.buyerTotalKes)}
                </button>
                <div className="flex flex-wrap gap-2 justify-between">
                  {checkoutId && (
                    <button
                      type="button"
                      onClick={handleManualVerify}
                      disabled={verifyingManual}
                      className="btn-secondary text-xs flex-1 justify-center"
                    >
                      {verifyingManual ? "Checking Safaricom…" : "Verify M-Pesa Status"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closePaymentModal}
                    className="btn-secondary text-xs flex-1 justify-center"
                  >
                    Edit Order
                  </button>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-left text-xs">
                  {directTillOption}
                </div>
              </form>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Mobile Checkout Bar */}
      {status === "idle" && !waitlistActive && cartLines.length > 0 && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] px-4 py-3 flex items-center justify-between gap-3 shadow-lg">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--mute)] font-semibold">
              {totalPasses} Pass{totalPasses === 1 ? "" : "es"}
            </div>
            <div className="text-base font-extrabold text-[var(--ink)] font-mono">
              {totals.buyerTotalKes > 0 ? formatKES(totals.buyerTotalKes) : "FREE"}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              checkoutBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
            }
            className="btn-gradient text-xs !py-2.5 !px-5"
          >
            Pay with M-Pesa →
          </button>
        </div>
      )}
    </div>
  );
}
