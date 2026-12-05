"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Check, Minus, Plus, Bell } from "lucide-react";
import { formatKES } from "@/lib/format";
import type { PublicEvent, PublicTier } from "@/lib/events-data";

export default function EventCheckoutClient({ event }: { event: PublicEvent }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [phone, setPhone] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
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
  const [verifyingManual, setVerifyingManual] = useState(false);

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

  const tiers: PublicTier[] =
    event.tiers && event.tiers.length > 0
      ? event.tiers
      : [{ n: "General Admission", p: 1000, l: 100 }];

  const selectedTier = tiers[selectedIdx] || tiers[0];
  const isSoldOut = selectedTier.l <= 0;
  const rawTotal = (selectedTier?.p || 0) * quantity;
  const groupMin = Number(selectedTier.groupDiscountMinQty || 0);
  const groupPct = Number(selectedTier.groupDiscountPct || 0);
  const groupDiscountKes =
    groupMin > 0 && groupPct > 0 && quantity >= groupMin
      ? Math.round((rawTotal * groupPct) / 100)
      : 0;
  const afterGroup = Math.max(0, rawTotal - groupDiscountKes);
  const discountKes = appliedPromo ? Math.min(afterGroup, appliedPromo.discountKes) : 0;
  const totalKes = Math.max(0, afterGroup - discountKes);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const refParam = new URLSearchParams(window.location.search).get("ref");
      if (refParam) setAffiliateCode(refParam.trim().toUpperCase());
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const applyPromo = async () => {
    if (!promoInput.trim()) return;
    setPromoMsg("");
    try {
      const res = await fetch("/api/promos/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: promoInput,
          eventId: event.id,
          tierId: selectedTier.id,
          quantity,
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
    setWaitBusy(true);
    setWaitMsg("");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.id,
          tierId: selectedTier.id,
          phone: waitPhone,
          fullName: waitName,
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
    const cleaned = phone.replace(/[\s-]/g, "");
    if (!/^(\+?254|0)?[17]\d{8}$/.test(cleaned)) {
      setErrMsg("Enter a valid Safaricom or Airtel number (e.g. 0712 345 678).");
      return;
    }

    setErrMsg("");
    setStatus("initiating");
    setCanManualVerify(false);

    try {
      const idemKey = `chk-${event.id}-${selectedTier.id || "t"}-${quantity}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({
          phone: cleaned,
          amount: totalKes,
          eventId: event.id,
          tierId: selectedTier.id,
          tierName: selectedTier.n,
          quantity,
          buyerName: buyerName.trim() || undefined,
          buyerEmail: buyerEmail.trim() || undefined,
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
      let attempts = 0;

      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        attempts += 1;
        if (attempts >= 10) setCanManualVerify(true);
      if (attempts > 45) {
          if (pollRef.current) clearInterval(pollRef.current);
          setStatus("failed");
          setErrMsg("We apologize, we were unable to process your payment. Try again.");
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
            setStatus("paid");
          } else if (sData.status === "failed" || sData.status === "expired") {
            if (pollRef.current) clearInterval(pollRef.current);
            setStatus("failed");
            setErrMsg("We apologize, we were unable to process your payment. Try again.");
          }
        } catch {
          // continue polling
        }
      }, 1500);
    } catch {
      setStatus("failed");
      setErrMsg("We apologize, we were unable to process your payment. Try again.");
    }
  };

  return (
    <div className="space-y-10">
      <section>
        <h2 className="text-2xl font-bold mb-5" style={{ fontFamily: "Syne" }}>
          Select Your Pass
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {tiers.map((tier, idx) => {
            const isSelected = idx === selectedIdx;
            const soldOut = tier.l <= 0;
            return (
              <div
                key={tier.id || tier.n}
                onClick={() => {
                  setSelectedIdx(idx);
                  setAppliedPromo(null);
                  setPromoMsg("");
                }}
                className={`card p-5 sm:p-6 flex flex-col gap-4 justify-between cursor-pointer transition-all ${
                  isSelected
                    ? "!border-[var(--ink)] ring-2 ring-[var(--b)]/25"
                    : "hover:border-[var(--ink)]/40"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-xs uppercase tracking-wider text-[var(--mute)] font-bold">
                      {tier.n}
                    </h3>
                    <span
                      className={`text-xs font-semibold ${
                        soldOut ? "text-[var(--a)]" : "text-[var(--b)]"
                      }`}
                    >
                      {soldOut ? "Sold out" : `${tier.l} remaining`}
                    </span>
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] mb-3" style={{ fontFamily: "Syne" }}>
                    {tier.p > 0 ? formatKES(tier.p) : "Free"}
                  </p>
                  {tier.perks && tier.perks.length > 0 && (
                    <ul className="text-sm text-[var(--mute)] space-y-1.5 list-none p-0">
                      {tier.perks.map((p) => (
                        <li key={p} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-[var(--b)] shrink-0 mt-0.5" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  className={`${
                    isSelected ? "btn-primary" : "btn-secondary"
                  } text-xs w-full justify-center`}
                >
                  {soldOut
                    ? isSelected
                      ? "Waitlist Selected"
                      : "Join Waitlist"
                    : isSelected
                    ? "Selected"
                    : "Choose Tier"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="card p-6 md:p-8 max-w-lg mx-auto w-full relative overflow-hidden shadow-md">
          <div className="kenya-ribbon absolute top-0 left-0 right-0" />

          {isSoldOut ? (
            <form onSubmit={handleJoinWaitlist} className="space-y-4 pt-2">
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5 text-[var(--a)]" />
                <div>
                  <h3 className="text-lg font-bold" style={{ fontFamily: "Syne" }}>
                    {selectedTier.n} is Sold Out
                  </h3>
                  <p className="text-xs text-[var(--mute)]">
                    Join the waitlist to get an instant SMS if reserved passes release or capacity expands.
                  </p>
                </div>
              </div>
              <input
                type="text"
                placeholder="Your name (optional)"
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
                {waitBusy ? "Saving…" : "Notify Me via SMS"}
              </button>
            </form>
          ) : status === "paid" ? (
            <div className="text-center space-y-4 pt-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border-2 border-[var(--b)] text-[var(--b)] flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-extrabold" style={{ fontFamily: "Syne" }}>
                Your Pass is Confirmed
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
              <button
                type="button"
                onClick={() => setStatus("idle")}
                className="btn-secondary text-xs w-full justify-center"
              >
                Buy Another Pass
              </button>
            </div>
          ) : status === "awaiting_pin" ? (
            <div className="text-center space-y-4 py-4">
              <div className="mpesa-pulse-ring mx-auto" />
              <h3 className="text-xl font-extrabold" style={{ fontFamily: "Syne" }}>
                Processing — please check your phone to authorize
              </h3>
              <p className="text-sm text-[var(--mute)]">
                Confirm the M-Pesa prompt on <b className="text-[var(--ink)]">{phone}</b> for{" "}
                <b className="text-[var(--b)]">{formatKES(totalKes)}</b>.
              </p>
              {errMsg && <p className="text-xs text-[var(--a)]">{errMsg}</p>}
              {canManualVerify && (
                <button
                  type="button"
                  onClick={handleManualVerify}
                  disabled={verifyingManual}
                  className="btn-secondary text-xs"
                >
                  {verifyingManual
                    ? "Checking Safaricom…"
                    : "Already paid? Verify M-Pesa Status"}
                </button>
              )}
            </div>
          ) : status === "failed" ? (
            <form onSubmit={handlePay} className="space-y-4 pt-2">
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-semibold">
                {errMsg || "We apologize, we were unable to process your payment. Try again."}
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Confirm M-Pesa Phone Number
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
                  }}
                />
              </div>
              <button
                type="submit"
                className="btn-gradient w-full text-sm py-3.5 justify-center"
              >
                Try Again • {formatKES(totalKes)}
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
                  onClick={() => {
                    setStatus("idle");
                    setErrMsg("");
                  }}
                  className="btn-secondary text-xs flex-1 justify-center"
                >
                  Edit Order
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handlePay} className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 mb-1">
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
                    <h3 className="text-xl font-bold" style={{ fontFamily: "Syne" }}>
                      Lipa na M-Pesa
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--mute)]">
                    {selectedTier?.n} • {formatKES(selectedTier?.p || 0)} each
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-[var(--mute)] block">
                    Total Due
                  </span>
                  <span className="text-xl font-extrabold text-[var(--ink)]" style={{ fontFamily: "Syne" }}>
                    {formatKES(totalKes)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                    Quantity
                  </label>
                  <div className="flex items-center justify-between border border-[var(--line)] rounded-xl px-2 py-1 bg-[var(--bg)]">
                    <button
                      type="button"
                      onClick={() => {
                        setQuantity((q) => Math.max(1, q - 1));
                        setAppliedPromo(null);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--surface)] bg-transparent border-0 text-[var(--ink)] cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-bold text-sm">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuantity((q) =>
                          Math.min(selectedTier.maxQuantity || 20, selectedTier.l, q + 1)
                        );
                        setAppliedPromo(null);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--surface)] bg-transparent border-0 text-[var(--ink)] cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {groupDiscountKes > 0 && (
                    <p className="text-[11px] text-[var(--b)] font-medium mt-1">
                      Group discount applied (-{formatKES(groupDiscountKes)})
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                    Your Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Your name"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Promo Code (Optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="e.g. NAIROBI20"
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
                  Email for Pass &amp; PDF Delivery (Optional)
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="Your email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  M-Pesa Mobile Number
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
                <div className="text-xs text-[var(--a)]">{errMsg}</div>
              )}

              <button
                type="submit"
                disabled={status === "initiating"}
                className="btn-gradient w-full text-sm py-3.5 justify-center"
              >
                {status === "initiating"
                  ? "Processing — please check your phone to authorize…"
                  : `Lock In Spot • ${formatKES(totalKes)}`}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
