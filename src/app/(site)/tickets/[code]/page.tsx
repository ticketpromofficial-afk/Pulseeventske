"use client";

import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import QRCode from "qrcode";
import { Printer, Download, Copy, Check, Share2, Calendar, ArrowRightLeft, MapPin, Gift } from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import { formatKES } from "@/lib/format";
import { downloadTicketPdf } from "@/lib/pdf-ticket";
import { validateEmail, validatePersonName, validatePhone } from "@/lib/form-validation";

interface TicketProps {
  params: Promise<{ code: string }>;
}

interface TicketDetails {
  code: string;
  hash: string;
  status: "valid" | "used" | "void";
  usedAt?: string | null;
  phoneMasked?: string;
  mpesaReceipt?: string;
  tierName: string;
  priceKes: number;
  isGift?: boolean;
  giftedByName?: string | null;
  giftMessage?: string | null;
  event?: {
    id: string;
    slug: string;
    title: string;
    venue: string;
    dateLabel: string;
    gateInstructions?: string | null;
  } | null;
}

function TicketPassContent({ code }: { code: string }) {
  const cleanCode = code ? decodeURIComponent(code).toUpperCase() : "TKT-PASS";
  const searchParams = useSearchParams();
  const accessToken = searchParams.get("t") || "";

  const [ticket, setTicket] = useState<TicketDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundErr, setNotFoundErr] = useState(false);
  const [requiresTokenErr, setRequiresTokenErr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Transfer / Gift Pass modal state
  const [showTransfer, setShowTransfer] = useState(false);
  const [fromPhone, setFromPhone] = useState("");
  const [toPhone, setToPhone] = useState("");
  const [isGiftTransfer, setIsGiftTransfer] = useState(true);
  const [giftedByName, setGiftedByName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [giftMessage, setGiftMessage] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferMsg, setTransferMsg] = useState("");
  const [transferredNewCode, setTransferredNewCode] = useState("");
  const [transferredNewToken, setTransferredNewToken] = useState("");

  useEffect(() => {
    let active = true;
    const url = accessToken
      ? `/api/tickets/${encodeURIComponent(cleanCode)}?t=${encodeURIComponent(accessToken)}`
      : `/api/tickets/${encodeURIComponent(cleanCode)}`;

    fetch(url)
      .then(async (res) => {
        if (res.status === 403) {
          const data = await res.json().catch(() => ({}));
          if (data?.requiresToken && active) {
            setRequiresTokenErr(true);
          }
          throw new Error("Token required");
        }
        if (!res.ok) throw new Error("Not found");
        return res.json();
      })
      .then(async (data) => {
        if (!active || !data?.ticket) return;
        setTicket(data.ticket);
        const qrPayload = JSON.stringify({
          code: data.ticket.code,
          hash: data.ticket.hash,
        });
        const qrUrl = await QRCode.toDataURL(qrPayload, {
          width: 320,
          margin: 2,
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (active) setQrDataUrl(qrUrl);
      })
      .catch(() => {
        if (active) setNotFoundErr(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cleanCode, accessToken]);

  const baseUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://ticketprom.co.ke";
  const sharePath = accessToken
    ? `/tickets/${cleanCode}?t=${encodeURIComponent(accessToken)}`
    : `/tickets/${cleanCode}`;
  const shareText = encodeURIComponent(
    `My TicketProm pass (${cleanCode}): ${baseUrl}${sharePath}`
  );

  const handleDownloadPdf = async () => {
    if (!ticket) return;
    setDownloadingPdf(true);
    try {
      await downloadTicketPdf([
        {
          code: ticket.code,
          hash: ticket.hash,
          eventTitle: ticket.event?.title || "TicketProm Event",
          venue: ticket.event?.venue || "Kenya",
          dateLabel: ticket.event?.dateLabel || "Upcoming",
          tierName: ticket.tierName,
          priceLabel: ticket.priceKes > 0 ? formatKES(ticket.priceKes) : "Complimentary",
          receiptNumber: ticket.mpesaReceipt || "VERIFIED",
          phoneMasked: ticket.phoneMasked,
          gateInstructions: ticket.event?.gateInstructions,
        },
      ]);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopy = () => {
    try {
      navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromPhoneCheck = validatePhone(fromPhone, { required: true });
    if (!fromPhoneCheck.valid || !fromPhoneCheck.normalized) {
      setTransferMsg(fromPhoneCheck.error || "Enter your valid Kenyan phone number.");
      return;
    }
    const toPhoneCheck = validatePhone(toPhone, { required: true });
    if (!toPhoneCheck.valid || !toPhoneCheck.normalized) {
      setTransferMsg(toPhoneCheck.error || "Enter a valid recipient Kenyan phone number.");
      return;
    }
    if (isGiftTransfer) {
      const fromNameCheck = validatePersonName(giftedByName, { required: false, label: "Your Name" });
      if (!fromNameCheck.valid) {
        setTransferMsg(fromNameCheck.error || "Enter a valid name.");
        return;
      }
      const toNameCheck = validatePersonName(recipientName, {
        required: true,
        label: "Recipient Name",
      });
      if (!toNameCheck.valid) {
        setTransferMsg(toNameCheck.error || "Enter the recipient's full name.");
        return;
      }
      const toEmailCheck = validateEmail(recipientEmail, { required: false });
      if (!toEmailCheck.valid) {
        setTransferMsg(toEmailCheck.error || "Enter a valid recipient email.");
        return;
      }
    }
    setTransferring(true);
    setTransferMsg("");
    try {
      const res = await fetch(
        `/api/tickets/${encodeURIComponent(cleanCode)}/transfer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fromPhone: fromPhoneCheck.normalized,
            toPhone: toPhoneCheck.normalized,
            isGift: isGiftTransfer,
            giftedByName: isGiftTransfer ? giftedByName.trim() || undefined : undefined,
            recipientName: isGiftTransfer ? recipientName.trim() : undefined,
            recipientEmail: isGiftTransfer ? recipientEmail.trim() || undefined : undefined,
            giftMessage: isGiftTransfer ? giftMessage.trim() || undefined : undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Transfer failed.");
      }
      setTransferredNewCode(data.newCode);
      setTransferredNewToken(data.newAccessToken || "");
      setTransferMsg(data.message);
      setTicket((prev) => (prev ? { ...prev, status: "void" } : prev));
    } catch (err) {
      setTransferMsg(err instanceof Error ? err.message : "Transfer failed.");
    } finally {
      setTransferring(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="pt-24 sm:pt-28 pb-20 min-h-screen px-4 sm:px-6 flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between mb-4 no-print">
            <BackButton fallbackHref="/my-tickets" label="Back" />
          </div>

          {loading ? (
            <div className="panel p-10 text-center text-sm text-[var(--mute)]">
              Loading your ticket pass…
            </div>
          ) : requiresTokenErr ? (
            <div className="panel p-8 text-center space-y-4">
              <h1 className="text-xl font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                Pass Verification Required
              </h1>
              <p className="text-xs text-[var(--mute)]">
                For your security, ticket pass <b className="font-mono">{cleanCode}</b> requires your secure pass link or M-Pesa receipt confirmation.
              </p>
              <Link href="/my-tickets" className="btn-primary text-xs">
                Recover Pass in My Tickets →
              </Link>
            </div>
          ) : notFoundErr || !ticket ? (
            <div className="panel p-8 text-center space-y-4">
              <h1 className="text-xl font-bold" style={{ fontFamily: "Syne" }}>
                Ticket Not Found
              </h1>
              <p className="text-xs text-[var(--mute)]">
                No valid pass was found for code <b className="font-mono">{cleanCode}</b>.
              </p>
              <Link href="/events" className="btn-primary text-xs">
                Browse Events
              </Link>
            </div>
          ) : (
            <div className="card overflow-hidden shadow-md relative">
              <div className="kenya-ribbon" />
              <div className="p-6 kenya-flag-cover text-white border-b border-[var(--line)]">
                <div className="flex justify-between items-start mb-3">
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-white/10 border border-white/20 text-white">
                    TICKETPROM
                  </span>
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                      ticket.status === "valid"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : ticket.status === "used"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-red-500/20 text-red-300 border border-red-500/40"
                    }`}
                  >
                    {ticket.status === "valid"
                      ? "VALID PASS"
                      : ticket.status === "used"
                      ? "USED / ADMITTED"
                      : "VOID / TRANSFERRED"}
                  </span>
                </div>

                <h1 className="text-2xl font-extrabold leading-tight mb-2 text-white" style={{ fontFamily: "Syne" }}>
                  {ticket.event?.title || "TicketProm Event"}
                </h1>
                <p className="text-xs text-white/75 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#e11d38]" />
                  <span>
                    {ticket.event?.dateLabel || "Upcoming"} •{" "}
                    {ticket.event?.venue || "Kenya"}
                  </span>
                </p>
              </div>

              <div className="p-6 space-y-6 bg-[var(--card)]">
                {ticket.isGift && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                      <Gift className="w-4 h-4 shrink-0" />
                      <span>
                        Gift Pass{ticket.giftedByName ? ` from ${ticket.giftedByName}` : ""}
                      </span>
                    </div>
                    {ticket.giftMessage && (
                      <p className="text-xs italic text-[var(--ink)] m-0">
                        “{ticket.giftMessage}”
                      </p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-[var(--mute)] uppercase tracking-wider block text-[10px] mb-1">
                      Pass Tier
                    </span>
                    <b className="text-sm text-[var(--ink)]">{ticket.tierName}</b>
                  </div>
                  <div>
                    <span className="text-[var(--mute)] uppercase tracking-wider block text-[10px] mb-1">
                      Amount
                    </span>
                    <b className="text-sm text-[var(--ink)]">
                      {ticket.priceKes > 0 ? formatKES(ticket.priceKes) : "Complimentary"}
                    </b>
                  </div>
                  <div>
                    <span className="text-[var(--mute)] uppercase tracking-wider block text-[10px] mb-1">
                      M-Pesa Receipt
                    </span>
                    <b className="text-sm text-[var(--b)] font-mono">
                      {ticket.mpesaReceipt || "VERIFIED"}
                    </b>
                  </div>
                  <div>
                    <span className="text-[var(--mute)] uppercase tracking-wider block text-[10px] mb-1">
                      Phone
                    </span>
                    <b className="text-sm text-[var(--mute)] font-mono">
                      {ticket.phoneMasked || "Verified"}
                    </b>
                  </div>
                </div>

                {/* Scannable QR Code */}
                <div className="bg-white p-5 rounded-2xl flex flex-col items-center justify-center border border-[#e4e7e5]">
                  {qrDataUrl ? (
                    <Image
                      src={qrDataUrl}
                      alt={`QR Code for ticket ${ticket.code}`}
                      width={192}
                      height={192}
                      unoptimized
                      className="w-48 h-48"
                    />
                  ) : (
                    <div className="w-48 h-48 flex items-center justify-center text-xs text-gray-500">
                      Generating QR…
                    </div>
                  )}

                  <div className="mt-3 text-center">
                    <span className="text-[10px] text-gray-500 uppercase tracking-widest block font-medium">
                      Ticket Code
                    </span>
                    <span className="font-mono font-black text-xl text-black tracking-wider">
                      {ticket.code}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf}
                    className="btn-primary text-xs justify-center"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingPdf ? "Building PDF…" : "Download PDF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-secondary text-xs justify-center"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Pass
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="btn-secondary text-xs justify-center"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? "Copied" : "Copy Code"}
                  </button>
                  <a
                    href={`https://wa.me/?text=${shareText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary text-xs justify-center"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  {ticket.event?.id && (
                    <a
                      href={`/api/events/${ticket.event.slug || ticket.event.id}/ics`}
                      className="btn-secondary text-xs justify-center col-span-2"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Save Date to Calendar
                    </a>
                  )}
                </div>

                {ticket.status === "valid" && (
                  <button
                    type="button"
                    onClick={() => setShowTransfer(true)}
                    className="btn-primary w-full text-xs justify-center no-print"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Gift or Transfer Pass
                  </button>
                )}

                <p className="text-[11px] text-[var(--mute)] text-center leading-relaxed">
                  {ticket.event?.gateInstructions ||
                    "Present this pass at the gate for entry."}
                </p>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />

      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 no-print overflow-y-auto">
          <div className="panel p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold" style={{ fontFamily: "Syne" }}>
                {isGiftTransfer ? "Gift Ticket Pass" : "Transfer Ticket Pass"}
              </h3>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isGiftTransfer}
                  onChange={(e) => setIsGiftTransfer(e.target.checked)}
                  className="!w-4 !h-4 accent-[#006b3f]"
                />
                Gift mode
              </label>
            </div>
            <p className="text-xs text-[var(--mute)]">
              Voids <b className="font-mono">{cleanCode}</b> and sends a fresh QR pass to the recipient’s Kenyan phone number.
            </p>
            <form onSubmit={handleTransfer} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Phone
                </label>
                <input
                  type="tel"
                  required
                  placeholder="Phone"
                  value={fromPhone}
                  onChange={(e) => setFromPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Recipient Phone
                </label>
                <input
                  type="tel"
                  required
                  placeholder="Recipient Phone"
                  value={toPhone}
                  onChange={(e) => setToPhone(e.target.value)}
                />
              </div>
              {isGiftTransfer && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Full Name (optional)"
                      value={giftedByName}
                      onChange={(e) => setGiftedByName(e.target.value)}
                    />
                    <input
                      type="text"
                      required={isGiftTransfer}
                      placeholder="Recipient Name"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                    />
                  </div>
                  <input
                    type="email"
                    placeholder="Recipient Email (optional)"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                  />
                  <input
                    type="text"
                    maxLength={320}
                    placeholder="Personal gift note (optional)"
                    value={giftMessage}
                    onChange={(e) => setGiftMessage(e.target.value)}
                  />
                </>
              )}
              {transferMsg && (
                <p className="text-xs font-medium text-[var(--b)]">{transferMsg}</p>
              )}
              {transferredNewCode && (
                <Link
                  href={`/tickets/${transferredNewCode}${transferredNewToken ? `?t=${encodeURIComponent(transferredNewToken)}` : ""}`}
                  className="btn-gradient w-full justify-center text-xs"
                >
                  Open Recipient Pass ({transferredNewCode})
                </Link>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTransfer(false)}
                  className="btn-secondary text-xs"
                >
                  Close
                </button>
                {!transferredNewCode && (
                  <button
                    type="submit"
                    disabled={transferring}
                    className="btn-primary text-xs"
                  >
                    {transferring ? "Transferring…" : "Confirm Transfer"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function TicketPassPage({ params }: TicketProps) {
  const { code } = use(params);
  return (
    <Suspense
      fallback={
        <main className="pt-28 pb-20 min-h-screen px-4 flex items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
          <div className="panel p-10 text-center text-sm text-[var(--mute)]">
            Loading your ticket pass…
          </div>
        </main>
      }
    >
      <TicketPassContent code={code} />
    </Suspense>
  );
}
