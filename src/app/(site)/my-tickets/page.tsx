"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Gift,
  Repeat,
  Ticket as TicketIcon,
  Upload,
  Check,
  Search,
  ExternalLink,
  X,
} from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import { formatKES } from "@/lib/format";
import {
  computeResaleQuote,
  EXTERNAL_TICKET_PLATFORMS,
} from "@/lib/resale";
import { validateEmail, validatePersonName, validatePhone } from "@/lib/form-validation";

interface RecoveredTicket {
  code: string;
  accessToken?: string;
  status: string;
  holderPhone?: string;
  isGift?: boolean;
  giftedByName?: string | null;
  giftMessage?: string | null;
  resaleListingId?: string | null;
  resaleStatus?: string | null;
  resaleAskingKes?: number | null;
  resaleNetKes?: number | null;
  eventTitle: string;
  venue: string;
  startsAt: string;
  tierName: string;
  priceKes: number;
  receipt: string;
}

interface VerifiedResaleItem {
  id: string;
  ticketSource: string;
  eventTitle: string;
  venue: string;
  county: string;
  dateLabel: string;
  tierName: string;
  platform: string;
  originalPriceKes: number;
  askingPriceKes: number;
  buyerFeeKes: number;
  buyerTotalKes: number;
}

interface SellerSubmissionRow {
  id: string;
  ticket_source: string;
  external_platform?: string | null;
  external_event_title?: string | null;
  external_tier_name?: string | null;
  asking_price_kes: number;
  seller_net_kes: number;
  status: string;
  payout_status: string;
  payout_reference?: string | null;
  admin_notes?: string | null;
  events?: { title?: string } | Array<{ title?: string }> | null;
}

function MyTicketsContent() {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<"passes" | "resale" | "gift">(
    initialTabParam === "resale"
      ? "resale"
      : initialTabParam === "gift"
      ? "gift"
      : "passes"
  );

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "resale" || t === "gift" || t === "passes") {
      setActiveTab(t);
    }
  }, [searchParams]);

  // Tab 1: My Passes lookup state
  const [lookupMode, setLookupMode] = useState<"mpesa" | "email">("mpesa");
  const [phone, setPhone] = useState("");
  const [receipt, setReceipt] = useState("");
  const [email, setEmail] = useState("");
  const [orderId, setOrderId] = useState("");
  const [orderUrl, setOrderUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tickets, setTickets] = useState<RecoveredTicket[] | null>(null);

  // Inline gift drawer from recovered pass
  const [giftCodeTarget, setGiftCodeTarget] = useState<string | null>(null);
  const [inlineGiftFromPhone, setInlineGiftFromPhone] = useState("");
  const [inlineGiftName, setInlineGiftName] = useState("");
  const [inlineGiftToName, setInlineGiftToName] = useState("");
  const [inlineGiftToPhone, setInlineGiftToPhone] = useState("");
  const [inlineGiftToEmail, setInlineGiftToEmail] = useState("");
  const [inlineGiftMsg, setInlineGiftMsg] = useState("");
  const [inlineGiftBusy, setInlineGiftBusy] = useState(false);
  const [inlineGiftStatus, setInlineGiftStatus] = useState("");
  const [inlineGiftNewUrl, setInlineGiftNewUrl] = useState("");

  // Tab 2: Fan-to-Platform Sell Ticket Form
  const [ticketSource, setTicketSource] = useState<"ticketprom" | "external">("external");
  const [tpCode, setTpCode] = useState("");
  const [tpHolderPhone, setTpHolderPhone] = useState("");
  const [tpOrigPrice, setTpOrigPrice] = useState("1500");

  const [extPlatform, setExtPlatform] = useState<string>(EXTERNAL_TICKET_PLATFORMS[0]);
  const [extEventTitle, setExtEventTitle] = useState("");
  const [extEventDate, setExtEventDate] = useState("");
  const [extVenue, setExtVenue] = useState("");
  const [extTierName, setExtTierName] = useState("General Admission");
  const [extTicketRef, setExtTicketRef] = useState("");
  const [extOrigPrice, setExtOrigPrice] = useState("1500");
  const [proofUrl, setProofUrl] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);

  const [askingPrice, setAskingPrice] = useState("1500");
  const [sellerName, setSellerName] = useState("");
  const [payoutPhone, setPayoutPhone] = useState("");
  const [sellerEmail, setSellerEmail] = useState("");
  const [sellBusy, setSellBusy] = useState(false);
  const [sellErr, setSellErr] = useState("");
  const [sellSuccess, setSellSuccess] = useState("");

  // Seller Submission Status Check & Public Verified Resale Inventory
  const [trackPhone, setTrackPhone] = useState("");
  const [mySubmissions, setMySubmissions] = useState<SellerSubmissionRow[] | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);

  const [verifiedInventory, setVerifiedInventory] = useState<VerifiedResaleItem[]>([]);
  const [buyingListing, setBuyingListing] = useState<VerifiedResaleItem | null>(null);
  const [buyPhone, setBuyPhone] = useState("");
  const [buyName, setBuyName] = useState("");
  const [buyEmail, setBuyEmail] = useState("");
  const [buyBusy, setBuyBusy] = useState(false);
  const [buyCheckoutId, setBuyCheckoutId] = useState("");
  const [buyStatusMsg, setBuyStatusMsg] = useState("");
  const [buyOrderUrl, setBuyOrderUrl] = useState("");
  const [buyPaidPassUrl, setBuyPaidPassUrl] = useState("");
  const [buyVerifyBusy, setBuyVerifyBusy] = useState(false);

  // Tab 3: Standalone Gift Pass Form
  const [tabGiftCode, setTabGiftCode] = useState("");
  const [tabGiftFromPhone, setTabGiftFromPhone] = useState("");
  const [tabGiftFromName, setTabGiftFromName] = useState("");
  const [tabGiftToName, setTabGiftToName] = useState("");
  const [tabGiftToPhone, setTabGiftToPhone] = useState("");
  const [tabGiftToEmail, setTabGiftToEmail] = useState("");
  const [tabGiftMessage, setTabGiftMessage] = useState("");
  const [tabGiftBusy, setTabGiftBusy] = useState(false);
  const [tabGiftStatus, setTabGiftStatus] = useState("");
  const [tabGiftNewUrl, setTabGiftNewUrl] = useState("");

  const activeOrigPrice =
    ticketSource === "ticketprom" ? Number(tpOrigPrice || 0) : Number(extOrigPrice || 0);

  const liveQuote = useMemo(
    () => computeResaleQuote(activeOrigPrice, Number(askingPrice || 0)),
    [activeOrigPrice, askingPrice]
  );

  const loadVerifiedInventory = async () => {
    try {
      const res = await fetch("/api/resale");
      if (res.ok) {
        const data = await res.json();
        setVerifiedInventory(data.listings || []);
      }
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    if (activeTab === "resale") {
      loadVerifiedInventory();
    }
  }, [activeTab]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lookupMode === "mpesa") {
      const pCheck = validatePhone(phone, { required: true });
      if (!pCheck.valid) {
        setError(pCheck.error || "Enter a valid Kenyan mobile number.");
        return;
      }
    } else {
      const eCheck = validateEmail(email, { required: true });
      if (!eCheck.valid) {
        setError(eCheck.error || "Enter a valid email address.");
        return;
      }
    }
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

  const handleStartResaleFromPass = (t: RecoveredTicket) => {
    setTicketSource("ticketprom");
    setTpCode(t.code);
    setTpHolderPhone(t.holderPhone || phone || "");
    setPayoutPhone(t.holderPhone || phone || "");
    const price = t.priceKes > 0 ? t.priceKes : 1000;
    setTpOrigPrice(String(price));
    setAskingPrice(String(price));
    setSellErr("");
    setSellSuccess("");
    setActiveTab("resale");
  };

  const handleCancelResale = async (listingId: string, holderPhoneInput?: string) => {
    const hPhone = holderPhoneInput || phone || trackPhone;
    if (!hPhone) {
      setError("Enter your M-Pesa phone number to cancel the listing.");
      return;
    }
    try {
      const res = await fetch("/api/resale", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId, holderPhone: hPhone }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not cancel listing.");
      }
      setTickets((prev) =>
        prev
          ? prev.map((t) =>
              t.resaleListingId === listingId
                ? { ...t, status: "valid", resaleStatus: null, resaleListingId: null }
                : t
            )
          : prev
      );
      if (trackPhone) {
        handleTrackSubmissions();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed.");
    }
  };

  const handleUploadProof = async (file: File) => {
    setUploadingProof(true);
    setSellErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/resale/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.url) {
        throw new Error(data.error || "Proof upload failed.");
      }
      setProofUrl(data.url);
    } catch (err) {
      setSellErr(err instanceof Error ? err.message : "Failed to upload ticket proof.");
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitResale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSellErr("");
    setSellSuccess("");

    if (!liveQuote.valid) {
      setSellErr(liveQuote.error || "Asking price exceeds 120% cap.");
      return;
    }

    const nameCheck = validatePersonName(sellerName, { required: true, label: "Full Name" });
    if (!nameCheck.valid) {
      setSellErr(nameCheck.error || "Enter your full name.");
      return;
    }
    const payoutCheck = validatePhone(payoutPhone, { required: true });
    if (!payoutCheck.valid || !payoutCheck.normalized) {
      setSellErr(payoutCheck.error || "Enter a valid Kenyan payout phone.");
      return;
    }
    if (ticketSource === "ticketprom") {
      const holderCheck = validatePhone(tpHolderPhone, { required: true });
      if (!holderCheck.valid) {
        setSellErr(holderCheck.error || "Enter the valid holder Kenyan phone.");
        return;
      }
    }
    const sellerEmailCheck = validateEmail(sellerEmail, { required: true });
    if (!sellerEmailCheck.valid) {
      setSellErr(sellerEmailCheck.error || "Enter a valid email address for payout updates.");
      return;
    }

    setSellBusy(true);
    try {
      const payload =
        ticketSource === "ticketprom"
          ? {
              ticketSource: "ticketprom",
              ticketCode: tpCode,
              holderPhone: tpHolderPhone || payoutPhone,
              payoutPhone: payoutPhone || tpHolderPhone,
              originalPriceKes: Number(tpOrigPrice),
              askingPriceKes: Number(askingPrice),
              sellerName,
              sellerEmail,
            }
          : {
              ticketSource: "external",
              externalPlatform: extPlatform,
              externalEventTitle: extEventTitle,
              externalEventDate: extEventDate,
              externalVenue: extVenue,
              externalTierName: extTierName,
              externalTicketRef: extTicketRef,
              proofUrl,
              originalPriceKes: Number(extOrigPrice),
              askingPriceKes: Number(askingPrice),
              holderPhone: payoutPhone,
              payoutPhone,
              sellerName,
              sellerEmail,
            };

      const res = await fetch("/api/resale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Submission failed.");
      }
      setSellSuccess(data.message || "Ticket submitted to TicketProm Resale Desk.");
      setTrackPhone(payoutPhone || tpHolderPhone);
      if (ticketSource === "external") {
        setExtEventTitle("");
        setExtTicketRef("");
        setProofUrl("");
      }
    } catch (err) {
      setSellErr(err instanceof Error ? err.message : "Could not submit ticket.");
    } finally {
      setSellBusy(false);
    }
  };

  const handleTrackSubmissions = async () => {
    if (!trackPhone.trim()) return;
    setTrackLoading(true);
    try {
      const res = await fetch(
        `/api/resale?sellerPhone=${encodeURIComponent(trackPhone.trim())}`
      );
      const data = await res.json();
      if (res.ok) {
        setMySubmissions(data.listings || []);
      }
    } finally {
      setTrackLoading(false);
    }
  };

  useEffect(() => {
    if (!buyCheckoutId) return;
    let cancelled = false;
    const startedAt = Date.now();
    const deadlineAt = startedAt + 5 * 60 * 1000;
    let lastVerifyAt = 0;

    const poll = setInterval(async () => {
      const now = Date.now();
      if (now >= deadlineAt) {
        setBuyCheckoutId("");
        setBuyStatusMsg("M-Pesa payment timed out after 5 minutes. Tap Verify M-Pesa Status or retry.");
        return;
      }
      try {
        const res = await fetch(
          `/api/orders/status?checkoutRequestId=${encodeURIComponent(buyCheckoutId)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.status === "paid") {
          setBuyCheckoutId("");
          setBuyStatusMsg(`Pass confirmed! M-Pesa Receipt: ${data.mpesaReceipt || "PAID"}`);
          if (data.tickets?.[0]?.code) {
            const t = data.tickets[0];
            setBuyPaidPassUrl(
              `/tickets/${t.code}${t.accessToken ? `?t=${encodeURIComponent(t.accessToken)}` : ""}`
            );
          }
          loadVerifiedInventory();
        } else if (data.status === "failed" || data.status === "expired") {
          setBuyCheckoutId("");
          setBuyStatusMsg(data.failureReason || "M-Pesa payment was not completed.");
        } else if (now - startedAt >= 18_000 && now - lastVerifyAt >= 12_000) {
          lastVerifyAt = now;
          const vRes = await fetch("/api/orders/verify-mpesa", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkoutRequestId: buyCheckoutId }),
          });
          if (vRes.ok && !cancelled) {
            const vData = await vRes.json();
            if (vData.status === "paid") {
              setBuyCheckoutId("");
              setBuyStatusMsg(`Pass confirmed! M-Pesa Receipt: ${vData.mpesaReceipt || "PAID"}`);
              if (vData.tickets?.[0]?.code) {
                const t = vData.tickets[0];
                setBuyPaidPassUrl(
                  `/tickets/${t.code}${t.accessToken ? `?t=${encodeURIComponent(t.accessToken)}` : ""}`
                );
              }
              loadVerifiedInventory();
            } else if (vData.status === "failed") {
              setBuyCheckoutId("");
              setBuyStatusMsg(vData.message || "M-Pesa payment was declined.");
            }
          }
        }
      } catch {
        // non-blocking poll
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [buyCheckoutId]);

  const handleVerifyBuyResaleMpesa = async () => {
    if (!buyCheckoutId || buyVerifyBusy) return;
    setBuyVerifyBusy(true);
    try {
      const res = await fetch("/api/orders/verify-mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRequestId: buyCheckoutId }),
      });
      const data = await res.json();
      if (data.status === "paid") {
        setBuyCheckoutId("");
        setBuyStatusMsg(`Pass confirmed! M-Pesa Receipt: ${data.mpesaReceipt || "PAID"}`);
        if (data.tickets?.[0]?.code) {
          const t = data.tickets[0];
          setBuyPaidPassUrl(
            `/tickets/${t.code}${t.accessToken ? `?t=${encodeURIComponent(t.accessToken)}` : ""}`
          );
        }
        loadVerifiedInventory();
      } else if (data.status === "failed") {
        setBuyCheckoutId("");
        setBuyStatusMsg(data.message || "M-Pesa payment was declined.");
      } else {
        setBuyStatusMsg(data.message || "Waiting for Safaricom confirmation…");
      }
    } finally {
      setBuyVerifyBusy(false);
    }
  };

  const handleBuyResale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyingListing) return;
    const bNameCheck = validatePersonName(buyName, { required: false, label: "Full Name" });
    if (!bNameCheck.valid) {
      setBuyStatusMsg(bNameCheck.error || "Enter a valid full name.");
      return;
    }
    const bEmailCheck = validateEmail(buyEmail, { required: true });
    if (!bEmailCheck.valid || !bEmailCheck.normalized) {
      setBuyStatusMsg(bEmailCheck.error || "Enter a valid email address for your QR pass.");
      return;
    }
    const bPhoneCheck = validatePhone(buyPhone, { required: true });
    if (!bPhoneCheck.valid || !bPhoneCheck.normalized) {
      setBuyStatusMsg(bPhoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    setBuyBusy(true);
    setBuyStatusMsg("");
    setBuyOrderUrl("");
    setBuyPaidPassUrl("");
    try {
      const res = await fetch("/api/resale/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: buyingListing.id,
          phone: bPhoneCheck.normalized,
          buyerName: bNameCheck.normalized || undefined,
          buyerEmail: bEmailCheck.normalized,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to send M-Pesa prompt.");
      }
      if (data.orderUrl) setBuyOrderUrl(data.orderUrl);
      if (data.checkoutRequestId) setBuyCheckoutId(data.checkoutRequestId);
      setBuyStatusMsg(data.customerMessage || "Enter your M-Pesa PIN to complete.");
    } catch (err) {
      setBuyStatusMsg(err instanceof Error ? err.message : "Purchase failed.");
    } finally {
      setBuyBusy(false);
    }
  };

  const handleSubmitGift = async (params: {
    code: string;
    fromPhone: string;
    giftedByName: string;
    recipientName: string;
    toPhone: string;
    recipientEmail: string;
    giftMessage: string;
    mode: "inline" | "tab";
  }) => {
    const setBusy = params.mode === "inline" ? setInlineGiftBusy : setTabGiftBusy;
    const setStatus = params.mode === "inline" ? setInlineGiftStatus : setTabGiftStatus;
    const setUrl = params.mode === "inline" ? setInlineGiftNewUrl : setTabGiftNewUrl;

    const fromCheck = validatePhone(params.fromPhone, { required: true });
    if (!fromCheck.valid || !fromCheck.normalized) {
      setStatus(fromCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    const toCheck = validatePhone(params.toPhone, { required: true });
    if (!toCheck.valid || !toCheck.normalized) {
      setStatus(toCheck.error || "Enter a valid recipient Kenyan mobile number.");
      return;
    }
    const toNameCheck = validatePersonName(params.recipientName, {
      required: true,
      label: "Recipient Name",
    });
    if (!toNameCheck.valid) {
      setStatus(toNameCheck.error || "Enter the recipient's full name.");
      return;
    }
    const toEmailCheck = validateEmail(params.recipientEmail, { required: false });
    if (!toEmailCheck.valid) {
      setStatus(toEmailCheck.error || "Enter a valid recipient email.");
      return;
    }

    setBusy(true);
    setStatus("");
    setUrl("");
    try {
      const res = await fetch(
        `/api/tickets/${encodeURIComponent(params.code.trim().toUpperCase())}/transfer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fromPhone: params.fromPhone,
            toPhone: params.toPhone,
            isGift: true,
            giftedByName: params.giftedByName,
            recipientName: params.recipientName,
            recipientEmail: params.recipientEmail || undefined,
            giftMessage: params.giftMessage || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gift could not be sent.");
      }
      setStatus(data.message || "Gift pass sent!");
      const passPath = `/tickets/${data.newCode}${
        data.newAccessToken ? `?t=${encodeURIComponent(data.newAccessToken)}` : ""
      }`;
      setUrl(passPath);
      if (params.mode === "inline") {
        setTickets((prev) =>
          prev
            ? prev.map((t) =>
                t.code === params.code ? { ...t, status: "void" } : t
              )
            : prev
        );
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to send gift pass.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="pt-28 pb-20 min-h-screen px-4 sm:px-6 max-w-2xl mx-auto">
        <div className="mb-4">
          <BackButton fallbackHref="/" label="Back" />
        </div>

        {/* 3-Tab Fan Hub Switcher */}
        <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] mb-5">
          {[
            { id: "passes", label: "My Passes", icon: TicketIcon },
            { id: "resale", label: "Sell / Resale", icon: Repeat },
            { id: "gift", label: "Gift Pass", icon: Gift },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as "passes" | "resale" | "gift")}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border-0 cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                  active
                    ? "kenya-flag-selected shadow-sm"
                    : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: FIND & MANAGE PASSES */}
        {activeTab === "passes" && (
          <div className="panel !p-6 sm:!p-8 overflow-hidden relative">
            <div className="kenya-ribbon absolute top-0 left-0 right-0" />
            <h1
              className="text-2xl sm:text-3xl font-extrabold mb-2 mt-2"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              Find Your Tickets
            </h1>
            <p className="text-sm text-[var(--mute)] mb-6">
              Enter your M-Pesa phone number and confirmation code, or your email and order ID, to retrieve, gift, or sell your passes.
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
                    ? "kenya-flag-selected"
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
                    ? "kenya-flag-selected"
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
                      Phone
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="Phone"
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
                      placeholder="Receipt or Ticket Code"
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
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="Email Address"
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
                      className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm">{t.eventTitle}</span>
                            {t.isGift && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                                🎁 Gift
                              </span>
                            )}
                            {t.resaleStatus && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 uppercase">
                                Resale: {t.resaleStatus.replace(/_/g, " ")}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--mute)]">
                            {t.tierName} • {t.venue} • {t.startsAt}
                          </div>
                          <div className="text-xs font-mono text-emerald-400 mt-1">
                            {t.code} ({t.status.toUpperCase()}) • {formatKES(t.priceKes)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/tickets/${t.code}${
                              t.accessToken
                                ? `?t=${encodeURIComponent(t.accessToken)}`
                                : ""
                            }`}
                            className="btn text-xs whitespace-nowrap"
                          >
                            Open QR Pass →
                          </Link>
                          {t.status === "valid" && t.priceKes > 0 && (
                            <button
                              type="button"
                              onClick={() => handleStartResaleFromPass(t)}
                              className="btn-secondary !py-2 !px-3 text-xs whitespace-nowrap"
                            >
                              <Repeat className="w-3.5 h-3.5" />
                              Sell
                            </button>
                          )}
                          {t.status === "valid" && (
                            <button
                              type="button"
                              onClick={() => {
                                setGiftCodeTarget(
                                  giftCodeTarget === t.code ? null : t.code
                                );
                                setInlineGiftFromPhone(t.holderPhone || phone || "");
                                setInlineGiftStatus("");
                                setInlineGiftNewUrl("");
                              }}
                              className="btn-secondary !py-2 !px-3 text-xs whitespace-nowrap"
                            >
                              <Gift className="w-3.5 h-3.5" />
                              Gift
                            </button>
                          )}
                          {t.resaleListingId &&
                            (t.resaleStatus === "pending_review" ||
                              t.resaleStatus === "active") && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCancelResale(t.resaleListingId!, t.holderPhone)
                                }
                                className="btn-secondary !py-2 !px-3 text-xs text-red-400"
                              >
                                Cancel Resale
                              </button>
                            )}
                        </div>
                      </div>

                      {giftCodeTarget === t.code && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSubmitGift({
                              code: t.code,
                              fromPhone: inlineGiftFromPhone,
                              giftedByName: inlineGiftName,
                              recipientName: inlineGiftToName,
                              toPhone: inlineGiftToPhone,
                              recipientEmail: inlineGiftToEmail,
                              giftMessage: inlineGiftMsg,
                              mode: "inline",
                            });
                          }}
                          className="pt-3 border-t border-[var(--line)] space-y-2.5"
                        >
                          <div className="text-xs font-bold flex items-center gap-1.5">
                            <Gift className="w-3.5 h-3.5 text-[var(--b)]" />
                            Send {t.code} as a Gift
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Full Name (optional)"
                              value={inlineGiftName}
                              onChange={(e) => setInlineGiftName(e.target.value)}
                            />
                            <input
                              type="tel"
                              required
                              placeholder="Phone"
                              value={inlineGiftFromPhone}
                              onChange={(e) => setInlineGiftFromPhone(e.target.value)}
                            />
                            <input
                              type="text"
                              required
                              placeholder="Recipient Name"
                              value={inlineGiftToName}
                              onChange={(e) => setInlineGiftToName(e.target.value)}
                            />
                            <input
                              type="tel"
                              required
                              placeholder="Recipient Phone"
                              value={inlineGiftToPhone}
                              onChange={(e) => setInlineGiftToPhone(e.target.value)}
                            />
                          </div>
                          <input
                            type="email"
                            placeholder="Recipient Email (optional)"
                            value={inlineGiftToEmail}
                            onChange={(e) => setInlineGiftToEmail(e.target.value)}
                          />
                          <input
                            type="text"
                            maxLength={320}
                            placeholder="Personal gift note (optional)"
                            value={inlineGiftMsg}
                            onChange={(e) => setInlineGiftMsg(e.target.value)}
                          />
                          {inlineGiftStatus && (
                            <p className="text-xs text-[var(--b)] font-semibold">
                              {inlineGiftStatus}
                            </p>
                          )}
                          {inlineGiftNewUrl && (
                            <Link
                              href={inlineGiftNewUrl}
                              className="btn-gradient w-full justify-center text-xs"
                            >
                              Open Recipient Gift Pass →
                            </Link>
                          )}
                          <button
                            type="submit"
                            disabled={inlineGiftBusy}
                            className="btn-primary w-full justify-center text-xs"
                          >
                            {inlineGiftBusy ? "Sending Gift…" : "Send Gift Pass Now"}
                          </button>
                        </form>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SELL TICKET TO TICKETPROM + VERIFIED INVENTORY */}
        {activeTab === "resale" && (
          <div className="space-y-6">
            <div className="panel !p-6 sm:!p-8 overflow-hidden relative">
              <div className="kenya-ribbon absolute top-0 left-0 right-0" />
              <h1
                className="text-2xl sm:text-3xl font-extrabold mb-2 mt-2"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                Sell Your Ticket
              </h1>
              <p className="text-sm text-[var(--mute)] mb-5">
                Sell a pass you bought on TicketProm or another Kenyan ticketing platform directly to us. Capped at 120% of face value with a 5% seller + 5% buyer fee split.
              </p>

              {/* Source Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[var(--surface)] border border-[var(--line)] mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setTicketSource("external");
                    setSellErr("");
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
                    ticketSource === "external"
                      ? "kenya-flag-selected"
                      : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
                  }`}
                >
                  Other Platform Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTicketSource("ticketprom");
                    setSellErr("");
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
                    ticketSource === "ticketprom"
                      ? "kenya-flag-selected"
                      : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
                  }`}
                >
                  TicketProm Pass
                </button>
              </div>

              <form onSubmit={handleSubmitResale} className="space-y-4">
                {ticketSource === "ticketprom" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                        TicketProm Pass Code
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Pass Code"
                        value={tpCode}
                        onChange={(e) => setTpCode(e.target.value.toUpperCase())}
                        className="font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                        Phone
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="Phone"
                        value={tpHolderPhone}
                        onChange={(e) => setTpHolderPhone(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                        Original Price Paid (KES)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={tpOrigPrice}
                        onChange={(e) => setTpOrigPrice(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                        Asking Price (KES, max 120%)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={askingPrice}
                        onChange={(e) => setAskingPrice(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Original Platform
                        </label>
                        <select
                          value={extPlatform}
                          onChange={(e) => setExtPlatform(e.target.value)}
                        >
                          {EXTERNAL_TICKET_PLATFORMS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Ticket Reference / Code
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ticket Reference"
                          value={extTicketRef}
                          onChange={(e) => setExtTicketRef(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Event Name
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Event Name"
                          value={extEventTitle}
                          onChange={(e) => setExtEventTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Pass Tier
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Pass Tier"
                          value={extTierName}
                          onChange={(e) => setExtTierName(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Event Date
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Event Date"
                          value={extEventDate}
                          onChange={(e) => setExtEventDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Venue / City
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Venue / City"
                          value={extVenue}
                          onChange={(e) => setExtVenue(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Original Face Value (KES)
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={extOrigPrice}
                          onChange={(e) => setExtOrigPrice(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                          Your Asking Price (KES, max 120%)
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={askingPrice}
                          onChange={(e) => setAskingPrice(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                        Ticket Proof (PDF, JPG, or PNG screenshot)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="btn-secondary !py-2 !px-3.5 text-xs cursor-pointer inline-flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingProof
                              ? "Uploading…"
                              : proofUrl
                              ? "Replace Proof"
                              : "Upload Ticket Proof"}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadProof(f);
                            }}
                          />
                        </label>
                        {proofUrl && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            Proof uploaded
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Full Name"
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                      Phone
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="Phone"
                      value={payoutPhone}
                      onChange={(e) => setPayoutPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="Email Address"
                      value={sellerEmail}
                      onChange={(e) => setSellerEmail(e.target.value)}
                    />
                  </div>
                </div>

                {/* Live 120% Cap + 5% Seller / 5% Buyer Breakdown */}
                <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--mute)]">
                    <span>Max Allowed Asking Price (120%)</span>
                    <span className="font-mono text-[var(--ink)]">
                      {formatKES(liveQuote.maxAllowedKes)}
                    </span>
                  </div>
                  {liveQuote.valid ? (
                    <>
                      <div className="flex justify-between text-[var(--mute)]">
                        <span>Seller Verification Fee (5%)</span>
                        <span className="font-mono text-amber-400">
                          -{formatKES(liveQuote.sellerFeeKes)}
                        </span>
                      </div>
                      <div className="flex justify-between font-extrabold text-sm text-emerald-400 pt-1 border-t border-[var(--line)]">
                        <span>Net M-Pesa Payout (95%)</span>
                        <span className="font-mono">
                          {formatKES(liveQuote.sellerNetKes)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px] text-[var(--mute)]">
                        <span>Verified Buyer List Price (+5% buyer fee)</span>
                        <span className="font-mono">
                          {formatKES(liveQuote.buyerTotalKes)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-red-400 font-semibold pt-1">
                      {liveQuote.error}
                    </div>
                  )}
                </div>

                {sellErr && (
                  <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
                    {sellErr}
                  </div>
                )}
                {sellSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs">
                    {sellSuccess}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sellBusy || !liveQuote.valid}
                  className="btn-gradient w-full justify-center py-3 text-sm"
                >
                  {sellBusy ? "Submitting…" : "Submit Ticket for Payout"}
                </button>
              </form>
            </div>

            {/* Track Seller Submissions */}
            <div className="panel !p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold m-0">Track My Resale Submissions</h2>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    placeholder="Phone"
                    value={trackPhone}
                    onChange={(e) => setTrackPhone(e.target.value)}
                    className="!w-40 !py-1.5 !px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleTrackSubmissions}
                    disabled={trackLoading}
                    className="btn-secondary !py-1.5 !px-3 text-xs"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Check
                  </button>
                </div>
              </div>
              {mySubmissions && (
                <div className="space-y-2">
                  {mySubmissions.length === 0 ? (
                    <p className="text-xs text-[var(--mute)]">
                      No submissions found for that number.
                    </p>
                  ) : (
                    mySubmissions.map((s) => {
                      const evObj = Array.isArray(s.events) ? s.events[0] : s.events;
                      const label =
                        evObj?.title || s.external_event_title || "Resale Pass";
                      return (
                        <div
                          key={s.id}
                          className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold">
                              {label} ({s.external_platform || "TicketProm"})
                            </div>
                            <div className="text-[var(--mute)]">
                              Ask: {formatKES(s.asking_price_kes)} • Net Payout:{" "}
                              <b className="text-emerald-400">
                                {formatKES(s.seller_net_kes)}
                              </b>{" "}
                              • Status:{" "}
                              <b className="uppercase">{s.status.replace(/_/g, " ")}</b>
                            </div>
                          </div>
                          {(s.status === "pending_review" || s.status === "active") && (
                            <button
                              type="button"
                              onClick={() => handleCancelResale(s.id, trackPhone)}
                              className="btn-secondary !py-1 !px-2.5 text-[11px] text-red-400"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Verified TicketProm Resale Inventory */}
            <div className="panel !p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold m-0">
                  Verified Resale Inventory
                </h2>
                <span className="text-[11px] text-emerald-400 font-semibold">
                  100% Platform-Verified Passes
                </span>
              </div>

              {verifiedInventory.length === 0 ? (
                <p className="text-xs text-[var(--mute)] m-0">
                  No verified resale passes available right now. Check{" "}
                  <Link href="/events" className="underline text-[var(--ink)]">
                    upcoming events
                  </Link>{" "}
                  or submit a pass above.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {verifiedInventory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm">{item.eventTitle}</div>
                        <div className="text-xs text-[var(--mute)]">
                          {item.tierName} • {item.dateLabel} • {item.venue}
                        </div>
                        <div className="text-xs font-mono text-emerald-400 mt-1">
                          {formatKES(item.buyerTotalKes)} total (incl. 5% verification fee)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBuyingListing(item);
                          setBuyStatusMsg("");
                          setBuyOrderUrl("");
                        }}
                        className="btn-gradient !py-2 !px-4 text-xs whitespace-nowrap"
                      >
                        Buy Verified Pass
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: GIFT A PASS */}
        {activeTab === "gift" && (
          <div className="panel !p-6 sm:!p-8 overflow-hidden relative space-y-5">
            <div className="kenya-ribbon absolute top-0 left-0 right-0" />
            <div>
              <h1
                className="text-2xl sm:text-3xl font-extrabold mb-2 mt-2"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                Gift a Pass
              </h1>
              <p className="text-sm text-[var(--mute)]">
                Send an existing TicketProm pass to a friend with a personal gift message, or buy brand-new tickets as a gift during event checkout.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmitGift({
                  code: tabGiftCode,
                  fromPhone: tabGiftFromPhone,
                  giftedByName: tabGiftFromName,
                  recipientName: tabGiftToName,
                  toPhone: tabGiftToPhone,
                  recipientEmail: tabGiftToEmail,
                  giftMessage: tabGiftMessage,
                  mode: "tab",
                });
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Ticket Code"
                  value={tabGiftCode}
                  onChange={(e) => setTabGiftCode(e.target.value.toUpperCase())}
                  className="font-mono uppercase"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone"
                  value={tabGiftFromPhone}
                  onChange={(e) => setTabGiftFromPhone(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Full Name (optional)"
                  value={tabGiftFromName}
                  onChange={(e) => setTabGiftFromName(e.target.value)}
                />
                <input
                  type="text"
                  required
                  placeholder="Recipient Name"
                  value={tabGiftToName}
                  onChange={(e) => setTabGiftToName(e.target.value)}
                />
                <input
                  type="tel"
                  required
                  placeholder="Recipient Phone"
                  value={tabGiftToPhone}
                  onChange={(e) => setTabGiftToPhone(e.target.value)}
                />
                <input
                  type="email"
                  placeholder="Recipient Email (optional)"
                  value={tabGiftToEmail}
                  onChange={(e) => setTabGiftToEmail(e.target.value)}
                />
              </div>
              <input
                type="text"
                maxLength={320}
                placeholder="Personal Gift Message (optional)"
                value={tabGiftMessage}
                onChange={(e) => setTabGiftMessage(e.target.value)}
              />
              {tabGiftStatus && (
                <p className="text-xs font-semibold text-[var(--b)]">{tabGiftStatus}</p>
              )}
              {tabGiftNewUrl && (
                <Link
                  href={tabGiftNewUrl}
                  className="btn-gradient w-full justify-center text-xs"
                >
                  Open Recipient Gift Pass →
                </Link>
              )}
              <button
                type="submit"
                disabled={tabGiftBusy}
                className="btn-primary w-full justify-center text-sm py-3"
              >
                <Gift className="w-4 h-4" />
                {tabGiftBusy ? "Delivering Gift…" : "Send Gift Pass Now"}
              </button>
            </form>

            <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--mute)]">
                Buying a fresh gift for someone?
              </span>
              <Link href="/events" className="btn-secondary !py-1.5 !px-3 text-xs">
                Browse Events &amp; Gift at Checkout
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>
        )}
      </main>
      <Footer />

      {/* Verified Resale M-Pesa Purchase Modal */}
      {buyingListing && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setBuyingListing(null);
            setBuyCheckoutId("");
            setBuyPaidPassUrl("");
          }}
        >
          <div
            className="panel !p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto space-y-4 bg-[var(--card)] relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-extrabold" style={{ fontFamily: "Syne" }}>
                Buy Verified Pass • {formatKES(buyingListing.buyerTotalKes)}
              </h3>
              <button
                type="button"
                data-plain-btn="true"
                aria-label="Close purchase window"
                onClick={() => {
                  setBuyingListing(null);
                  setBuyCheckoutId("");
                  setBuyPaidPassUrl("");
                }}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center cursor-pointer shrink-0 hover:border-[var(--ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--mute)]">
              {buyingListing.eventTitle} ({buyingListing.tierName}). A fresh verified QR pass is issued to your phone on M-Pesa confirmation.
            </p>
            <form onSubmit={handleBuyResale} className="space-y-3">
              <input
                type="text"
                placeholder="Full Name (optional)"
                value={buyName}
                onChange={(e) => setBuyName(e.target.value)}
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={buyEmail}
                onChange={(e) => setBuyEmail(e.target.value)}
              />
              <input
                type="tel"
                required
                placeholder="Phone"
                value={buyPhone}
                onChange={(e) => setBuyPhone(e.target.value)}
              />
              {buyStatusMsg && (
                <p className="text-xs font-semibold text-emerald-400">
                  {buyStatusMsg}
                </p>
              )}
              {buyCheckoutId && (
                <button
                  type="button"
                  onClick={handleVerifyBuyResaleMpesa}
                  disabled={buyVerifyBusy}
                  className="btn-secondary w-full justify-center text-xs"
                >
                  {buyVerifyBusy ? "Checking Safaricom…" : "Verify M-Pesa Status"}
                </button>
              )}
              {buyPaidPassUrl && (
                <Link
                  href={buyPaidPassUrl}
                  className="btn-gradient w-full justify-center text-xs"
                >
                  Open Verified QR Pass →
                </Link>
              )}
              {buyOrderUrl && (
                <Link
                  href={buyOrderUrl}
                  className="btn-secondary w-full justify-center text-xs"
                >
                  Open Order Status Hub →
                </Link>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setBuyingListing(null);
                    setBuyCheckoutId("");
                    setBuyPaidPassUrl("");
                  }}
                  className="btn-secondary text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={buyBusy}
                  className="btn-gradient text-xs"
                >
                  {buyBusy
                    ? "Sending Prompt…"
                    : `Pay ${formatKES(buyingListing.buyerTotalKes)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function MyTicketsPage() {
  return (
    <Suspense
      fallback={
        <main className="pt-28 pb-20 min-h-screen px-4 flex items-center justify-center">
          <div className="panel p-8 text-sm text-[var(--mute)]">
            Loading My Tickets hub…
          </div>
        </main>
      }
    >
      <MyTicketsContent />
    </Suspense>
  );
}
