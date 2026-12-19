"use client";

import { Suspense, useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import PasswordInput from "@/components/ui/PasswordInput";
import { uploadEventMedia } from "@/lib/media-upload";
import {
  PlusCircle,
  X,
  Edit3,
  Upload,
  Tag,
  UserPlus,
  QrCode,
  Wallet,
  Sparkles,
  Copy,
  Trash2,
  LogOut,
  Bell,
  Share2,
} from "lucide-react";
import { EVENT_CATEGORIES, KENYAN_COUNTIES } from "@/lib/events-data";
import { formatKES, formatDate } from "@/lib/format";
import { validatePersonName, validatePhone } from "@/lib/form-validation";
import {
  fromKenyanDateTimeLocal,
  toKenyanDateTimeLocal,
} from "@/lib/sanitize";

interface DashboardTier {
  id?: string;
  name: string;
  price_kes: number;
  compare_at_price_kes?: number | null;
  badge_text?: string | null;
  capacity: number;
  sold: number;
  reserved: number;
  perks?: string[];
  sales_start?: string | null;
  sales_end?: string | null;
  tier_type?: string;
  tickets_per_unit?: number;
  min_quantity?: number;
  max_quantity?: number;
  max_scans?: number;
  seating_zone?: string | null;
  group_discount_min_qty?: number | null;
  group_discount_pct?: number;
}

interface DashboardEvent {
  id: string;
  slug?: string;
  title: string;
  status: string;
  category: string;
  description?: string;
  venue: string;
  county?: string;
  starts_at: string;
  ends_at?: string | null;
  poster_url?: string | null;
  promo_level: number;
  event_format?: "in_person" | "online" | "hybrid";
  fee_mode?: "pass_to_buyer" | "absorb";
  event_config?: { promoVideoUrl?: string | null; backgroundVideoUrl?: string | null } | null;
  promo_video_url?: string | null;
  background_video_url?: string | null;
  stream_url?: string | null;
  gate_instructions?: string | null;
  rejection_reason?: string | null;
  ticket_tiers?: DashboardTier[];
}

interface AttendeeRow {
  id: string;
  code: string;
  name: string;
  phone: string;
  eventId: string;
  event: string;
  tier: string;
  seatLabel?: string | null;
  scansUsed?: number;
  maxScans?: number;
  amount: number;
  receipt: string;
  status: "valid" | "used" | "void";
  date: string;
}

interface PromoRow {
  id: string;
  code: string;
  discount_type: string;
  discount_value: number;
  used_count: number;
  max_uses?: number | null;
  is_active: boolean;
  events?: { title?: string } | null;
}

interface AffiliateRow {
  id: string;
  code: string;
  promoter_name?: string | null;
  commission_pct: number;
  uses_count: number;
  revenue_kes: number;
  is_active: boolean;
  events?: { id?: string; slug?: string; title?: string } | null;
}

interface StaffRow {
  id: string;
  event_id: string;
  role: string;
  gate_name: string;
  is_active: boolean;
  events?: { title?: string } | null;
  profiles?: { full_name?: string; email?: string } | null;
}

interface ScanRow {
  id: number;
  gate_name: string;
  result: string;
  offline_synced: boolean;
  scanned_at: string;
  events?: { title?: string } | null;
  tickets?: { code?: string } | null;
}

interface PayoutSummaryRow {
  eventId: string;
  eventTitle: string;
  grossKes: number;
  feeKes: number;
  paidOutKes: number;
  netBalanceKes: number;
}

interface PayoutRow {
  id: string;
  payout_phone: string;
  net_kes: number;
  mpesa_reference?: string | null;
  status: string;
  created_at: string;
  events?: { title?: string } | null;
}

interface SponsorshipRow {
  id: string;
  event_title: string;
  target_amount_kes: number;
  status: string;
  matched_sponsor?: string | null;
  created_at: string;
}

function OrganizerDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<
    "overview" | "events" | "promos" | "staff" | "payouts"
  >("overview");
  const [selectedEvent, setSelectedEvent] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoRow[]>([]);
  const [affiliates, setAffiliates] = useState<AffiliateRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [recentScans, setRecentScans] = useState<ScanRow[]>([]);
  const [payoutSummaries, setPayoutSummaries] = useState<PayoutSummaryRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [sponsorships, setSponsorships] = useState<SponsorshipRow[]>([]);
  const [netRevenueStat, setNetRevenueStat] = useState<number | null>(null);
  const [grossRevenueStat, setGrossRevenueStat] = useState<number | null>(null);
  const [grossByEventStat, setGrossByEventStat] = useState<Record<string, number>>({});
  const [funnelStats, setFunnelStats] = useState<{
    paidOrders: number;
    abandonedOrders: number;
    abandonedKes: number;
    recoveryNudgesSent: number;
    waitlistLeads: number;
    waitlistByEvent: Record<string, number>;
  } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState("");
  const [createMsg, setCreateMsg] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCat, setNewCat] = useState("Music");
  const [newCounty, setNewCounty] = useState("Nairobi");
  const [newDate, setNewDate] = useState("");
  const [newEndsAt, setNewEndsAt] = useState("");
  const [newVenue, setNewVenue] = useState("");
  const [newTiers, setNewTiers] = useState<
    Array<{ name: string; price: string; capacity: string }>
  >([{ name: "Regular", price: "1500", capacity: "250" }]);
  const [newDesc, setNewDesc] = useState("");
  const [newPosterUrl, setNewPosterUrl] = useState("");
  const [newPromoVideoUrl, setNewPromoVideoUrl] = useState("");
  const [newBgVideoUrl, setNewBgVideoUrl] = useState("");
  const [newGateInstructions, setNewGateInstructions] = useState("");
  const [newStreamUrl, setNewStreamUrl] = useState("");
  const [newFeeMode, setNewFeeMode] = useState<"pass_to_buyer" | "absorb">("pass_to_buyer");
  const [uploadingNewPoster, setUploadingNewPoster] = useState(false);
  const [uploadingNewBgVideo, setUploadingNewBgVideo] = useState(false);
  const [newFormat, setNewFormat] = useState<"in_person" | "online" | "hybrid">("in_person");
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiCreateCaption, setAiCreateCaption] = useState("");

  const handleAiFillCreateEvent = async () => {
    if (!newTitle.trim()) {
      setCreateErr("Enter an Event Name first so AI can draft copy and tiers.");
      return;
    }
    setCreateErr("");
    setAiDrafting(true);
    try {
      const firstPrice = Number(newTiers[0]?.price || 1500);
      const res = await fetch("/api/ai/event-copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCat,
          county: newCounty,
          venue: newVenue.trim() || undefined,
          startsAt: newDate || undefined,
          eventFormat: newFormat,
          notes: newDesc.trim() || undefined,
          priceHintKes: Number.isFinite(firstPrice) ? firstPrice : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.draft) {
        setCreateErr(json?.error || "AI copilot could not draft event.");
        return;
      }
      const d = json.draft;
      if (d.description) setNewDesc(d.description);
      if (d.gateInstructions) setNewGateInstructions(d.gateInstructions);
      if (Array.isArray(d.suggestedTiers) && d.suggestedTiers.length > 0) {
        setNewTiers(
          d.suggestedTiers.map((t: { name: string; price_kes: number; capacity: number }) => ({
            name: t.name,
            price: String(t.price_kes),
            capacity: String(t.capacity),
          }))
        );
      }
      setAiCreateCaption(d.promoCaption || "");
    } catch {
      setCreateErr("Network error calling AI Event Copilot.");
    } finally {
      setAiDrafting(false);
    }
  };

  // Edit event + multi-tier modal state
  const [editingEvent, setEditingEvent] = useState<DashboardEvent | null>(null);
  const [editTiers, setEditTiers] = useState<DashboardTier[]>([]);
  const [deleteTierIds, setDeleteTierIds] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [uploadingBgVideo, setUploadingBgVideo] = useState(false);
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");

  // Promo & affiliate creation forms
  const [promoForm, setPromoForm] = useState({
    eventId: "",
    code: "",
    discountType: "percent" as "percent" | "fixed_kes",
    discountValue: "15",
    maxUses: "100",
  });
  const [affForm, setAffForm] = useState({
    eventId: "",
    code: "",
    promoterName: "",
    promoterPhone: "",
    commissionPct: "10",
  });

  // Gate staff form
  const [staffForm, setStaffForm] = useState({
    eventId: "",
    email: "",
    fullName: "",
    password: "",
    gateName: "Main Gate",
    role: "scanner" as "scanner" | "manager",
  });

  // Boost event modal state
  const [boostTarget, setBoostTarget] = useState<DashboardEvent | null>(null);
  const [boostPackage, setBoostPackage] = useState<"boost" | "spotlight" | "takeover">("boost");
  const [boostPhone, setBoostPhone] = useState("");
  const [boosting, setBoosting] = useState(false);
  const [boostCheckoutId, setBoostCheckoutId] = useState("");
  const [boostStage, setBoostStage] = useState<"idle" | "awaiting_pin" | "paid" | "failed">("idle");
  const [boostStatusMsg, setBoostStatusMsg] = useState("");
  const [boostVerifyBusy, setBoostVerifyBusy] = useState(false);

  const loadDashboard = () => {
    setLoading(true);
    fetch("/api/dashboard")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success) {
          const evs: DashboardEvent[] = data.events || [];
          setEvents(evs);
          setAttendees(data.attendees || []);
          setPromoCodes(data.promoCodes || []);
          setAffiliates(data.affiliates || []);
          setStaff(data.staff || []);
          setRecentScans(data.recentScans || []);
          setPayoutSummaries(data.payoutSummaries || []);
          setPayouts(data.payouts || []);
          setSponsorships(data.sponsorships || []);
          if (typeof data.stats?.netRevenueKes === "number") {
            setNetRevenueStat(data.stats.netRevenueKes);
          }
          if (typeof data.stats?.grossRevenueKes === "number") {
            setGrossRevenueStat(data.stats.grossRevenueKes);
          }
          if (data.stats?.grossByEvent) {
            setGrossByEventStat(data.stats.grossByEvent);
          }
          if (data.funnel) {
            setFunnelStats(data.funnel);
          }
          if (evs.length > 0) {
            const firstId = evs[0].id;
            setPromoForm((f) => (f.eventId ? f : { ...f, eventId: firstId }));
            setAffForm((f) => (f.eventId ? f : { ...f, eventId: firstId }));
            setStaffForm((f) => (f.eventId ? f : { ...f, eventId: firstId }));
          }
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (
      tabParam === "overview" ||
      tabParam === "events" ||
      tabParam === "promos" ||
      tabParam === "staff" ||
      tabParam === "payouts"
    ) {
      setActiveTab(tabParam);
    }
    if (searchParams.get("action") === "create") {
      setShowCreateModal(true);
    }
  }, [searchParams]);

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
    router.refresh();
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateErr("");
    setCreateMsg("");
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          cat: newCat,
          county: newCounty,
          date: newDate ? fromKenyanDateTimeLocal(newDate) : undefined,
          endsAt: newEndsAt ? fromKenyanDateTimeLocal(newEndsAt) : undefined,
          venue: newVenue,
          tiers: newTiers.map((t) => ({
            name: t.name.trim() || "Regular",
            price_kes: Math.max(0, Number(t.price) || 0),
            capacity: Math.max(1, Number(t.capacity) || 100),
          })),
          desc: newDesc,
          posterUrl: newPosterUrl.trim() || undefined,
          promoVideoUrl: newPromoVideoUrl.trim() || undefined,
          backgroundVideoUrl: newBgVideoUrl.trim() || undefined,
          gate_instructions: newGateInstructions.trim() || undefined,
          stream_url: newStreamUrl.trim() || undefined,
          fee_mode: newFeeMode,
          event_format: newFormat,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not publish event.");
      setShowCreateModal(false);
      setNewTitle("");
      setNewDate("");
      setNewEndsAt("");
      setNewVenue("");
      setNewTiers([{ name: "Regular", price: "1500", capacity: "250" }]);
      setNewDesc("");
      setNewPosterUrl("");
      setNewPromoVideoUrl("");
      setNewBgVideoUrl("");
      setNewGateInstructions("");
      setNewStreamUrl("");
      setNewFeeMode("pass_to_buyer");
      setCreateMsg(
        data.requiresApproval
          ? `"${data.event?.title || newTitle}" submitted for admin review and will go live once approved.`
          : `"${data.event?.title || newTitle}" is live on TicketProm.`
      );
      loadDashboard();
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : "Failed to list event.");
    } finally {
      setCreating(false);
    }
  };

  const openEditEvent = (ev: DashboardEvent) => {
    setActionErr("");
    setActionMsg("");
    setEditingEvent({
      ...ev,
      starts_at: toKenyanDateTimeLocal(ev.starts_at),
      fee_mode: ev.fee_mode === "absorb" ? "absorb" : "pass_to_buyer",
      promo_video_url:
        ev.promo_video_url || ev.event_config?.promoVideoUrl || "",
      background_video_url:
        ev.background_video_url || ev.event_config?.backgroundVideoUrl || "",
    });
    setEditTiers(
      (ev.ticket_tiers || []).map((t) => ({
        ...t,
        compare_at_price_kes: t.compare_at_price_kes ?? null,
        badge_text: t.badge_text ?? "",
        tier_type: t.tier_type || "general",
        tickets_per_unit: t.tickets_per_unit || 1,
        max_scans: t.max_scans || 1,
        group_discount_min_qty: t.group_discount_min_qty ?? null,
        group_discount_pct: t.group_discount_pct || 0,
      }))
    );
    setDeleteTierIds([]);
  };

  const handleUploadNewMedia = async (
    file: File | undefined,
    kind: "poster" | "video"
  ) => {
    if (!file) return;
    if (kind === "poster") setUploadingNewPoster(true);
    else setUploadingNewBgVideo(true);
    setCreateErr("");
    try {
      const url = await uploadEventMedia(file, kind);
      if (kind === "poster") setNewPosterUrl(url);
      else setNewBgVideoUrl(url);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : "Upload failed");
    } finally {
      if (kind === "poster") setUploadingNewPoster(false);
      else setUploadingNewBgVideo(false);
    }
  };

  const handleUploadPoster = async (file: File | undefined) => {
    if (!file || !editingEvent) return;
    setUploadingPoster(true);
    setActionErr("");
    try {
      const url = await uploadEventMedia(file, "poster");
      setEditingEvent((prev) => (prev ? { ...prev, poster_url: url } : prev));
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Poster upload failed");
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleUploadBgVideo = async (file: File | undefined) => {
    if (!file || !editingEvent) return;
    setUploadingBgVideo(true);
    setActionErr("");
    try {
      const url = await uploadEventMedia(file, "video");
      setEditingEvent((prev) =>
        prev ? { ...prev, background_video_url: url } : prev
      );
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : "Background video upload failed"
      );
    } finally {
      setUploadingBgVideo(false);
    }
  };

  const handleDeleteEvent = async (ev: DashboardEvent) => {
    if (
      !confirm(
        `Delete "${ev.title}" permanently? This can only be undone by recreating the event.`
      )
    ) {
      return;
    }
    setActionErr("");
    setActionMsg("");
    try {
      const res = await fetch(`/api/admin/events/${ev.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not delete event.");
      }
      setActionMsg(`Deleted "${ev.title}".`);
      loadDashboard();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    setSavingEdit(true);
    setActionErr("");
    setActionMsg("");
    try {
      const res = await fetch(`/api/admin/events/${editingEvent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editingEvent.title,
          category: editingEvent.category,
          venue: editingEvent.venue,
          county: editingEvent.county,
          description: editingEvent.description,
          poster_url: editingEvent.poster_url || null,
          event_format: editingEvent.event_format || "in_person",
          fee_mode: editingEvent.fee_mode || "pass_to_buyer",
          promo_video_url: editingEvent.promo_video_url || null,
          background_video_url: editingEvent.background_video_url || null,
          stream_url: editingEvent.stream_url || null,
          gate_instructions: editingEvent.gate_instructions || null,
          starts_at: fromKenyanDateTimeLocal(editingEvent.starts_at),
          tiers: editTiers,
          deleteTierIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update event");
      setEditingEvent(null);
      setActionMsg(`Updated "${data.event?.title || editingEvent.title}" & ticket tiers.`);
      loadDashboard();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr("");
    setActionMsg("");
    const res = await fetch("/api/dashboard/promos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "promo",
        eventId: promoForm.eventId,
        code: promoForm.code,
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue) || 10,
        maxUses: promoForm.maxUses ? Number(promoForm.maxUses) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || "Failed to create promo code.");
      return;
    }
    setPromoForm((f) => ({ ...f, code: "" }));
    setActionMsg(`Promo code ${data.promoCode?.code} created.`);
    loadDashboard();
  };

  const handleCreateAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr("");
    setActionMsg("");
    const promoterCheck = validatePersonName(affForm.promoterName, {
      required: true,
      label: "Promoter Name",
    });
    if (!promoterCheck.valid) {
      setActionErr(promoterCheck.error || "Enter a valid promoter name.");
      return;
    }
    const phoneCheck = validatePhone(affForm.promoterPhone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      setActionErr(phoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    const res = await fetch("/api/dashboard/promos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "affiliate",
        eventId: affForm.eventId,
        code: affForm.code,
        promoterName: promoterCheck.normalized || affForm.promoterName,
        promoterPhone: phoneCheck.normalized,
        commissionPct: Number(affForm.commissionPct) || 0,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || "Failed to create promoter link.");
      return;
    }
    setAffForm((f) => ({ ...f, code: "", promoterName: "", promoterPhone: "" }));
    setActionMsg(`Affiliate link ${data.affiliate?.code} created.`);
    loadDashboard();
  };

  const handleTogglePromo = async (id: string, kind: "promo" | "affiliate", isActive: boolean) => {
    await fetch("/api/dashboard/promos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, kind, isActive }),
    });
    loadDashboard();
  };

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr("");
    setActionMsg("");
    const res = await fetch("/api/dashboard/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(staffForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || "Could not assign gate staff.");
      return;
    }
    setStaffForm((f) => ({ ...f, email: "", fullName: "", password: "" }));
    setActionMsg(`Assigned ${staffForm.email} to ${staffForm.gateName}.`);
    loadDashboard();
  };

  const handleToggleStaff = async (id: string, isActive: boolean) => {
    await fetch("/api/dashboard/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isActive }),
    });
    loadDashboard();
  };

  const handleNotifyWaitlist = async (ev: DashboardEvent) => {
    setActionErr("");
    setActionMsg("");
    try {
      const res = await fetch("/api/dashboard/waitlist-notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: ev.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not notify waitlist.");
      setActionMsg(data.message || "Waitlist alerts dispatched.");
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Waitlist notify failed.");
    }
  };

  const handleCopyPromoBlast = (ev: DashboardEvent) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://ticketprom.co.ke";
    const url = `${origin}/events/${ev.slug || ev.id}`;
    const minP = Math.min(...(ev.ticket_tiers || [{ price_kes: 0 }]).map((t) => t.price_kes || 0));
    const blast =
      `🔥 ${ev.title} — ${formatDate(ev.starts_at)} at ${ev.venue}\n` +
      `${minP > 0 ? `Passes from ${formatKES(minP)} via M-Pesa.` : "Free entry — limited passes."}\n` +
      `Lock yours in before Early Bird closes: ${url}`;
    navigator.clipboard?.writeText(blast).catch(() => {});
    setActionMsg(`Copied WhatsApp promo blast for "${ev.title}"!`);
  };

  useEffect(() => {
    if (!boostCheckoutId || boostStage !== "awaiting_pin") return;
    let cancelled = false;
    const startedAt = Date.now();
    const deadlineAt = startedAt + 5 * 60 * 1000;
    let lastVerifyAt = 0;

    const poll = setInterval(async () => {
      const now = Date.now();
      if (now >= deadlineAt) {
        setBoostStage("failed");
        setBoostStatusMsg("M-Pesa prompt timed out after 5 minutes. Retry or verify status.");
        return;
      }
      try {
        const res = await fetch(
          `/api/orders/status?checkoutRequestId=${encodeURIComponent(boostCheckoutId)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.status === "paid") {
          setBoostStage("paid");
          setBoostStatusMsg(`Promotion confirmed (${data.mpesaReceipt || "PAID"})!`);
          setActionMsg(`Event boosted! M-Pesa receipt: ${data.mpesaReceipt || "PAID"}.`);
          loadDashboard();
        } else if (data.status === "failed" || data.status === "expired") {
          setBoostStage("failed");
          setBoostStatusMsg(data.failureReason || "M-Pesa payment was not completed.");
        } else if (now - startedAt >= 18_000 && now - lastVerifyAt >= 12_000) {
          lastVerifyAt = now;
          const vRes = await fetch("/api/orders/verify-mpesa", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkoutRequestId: boostCheckoutId }),
          });
          if (vRes.ok && !cancelled) {
            const vData = await vRes.json();
            if (vData.status === "paid") {
              setBoostStage("paid");
              setBoostStatusMsg(`Promotion confirmed (${vData.mpesaReceipt || "PAID"})!`);
              setActionMsg(`Event boosted! M-Pesa receipt: ${vData.mpesaReceipt || "PAID"}.`);
              loadDashboard();
            } else if (vData.status === "failed") {
              setBoostStage("failed");
              setBoostStatusMsg(vData.message || "M-Pesa payment was not completed.");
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
  }, [boostCheckoutId, boostStage]);

  const handleVerifyBoostMpesa = async () => {
    if (!boostCheckoutId || boostVerifyBusy) return;
    setBoostVerifyBusy(true);
    try {
      const res = await fetch("/api/orders/verify-mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRequestId: boostCheckoutId }),
      });
      const data = await res.json();
      if (data.status === "paid") {
        setBoostStage("paid");
        setBoostStatusMsg(`Promotion confirmed (${data.mpesaReceipt || "PAID"})!`);
        setActionMsg(`Event boosted! M-Pesa receipt: ${data.mpesaReceipt || "PAID"}.`);
        loadDashboard();
      } else if (data.status === "failed") {
        setBoostStage("failed");
        setBoostStatusMsg(data.message || "M-Pesa payment was declined.");
      } else {
        setBoostStatusMsg(data.message || "Waiting for Safaricom confirmation…");
      }
    } finally {
      setBoostVerifyBusy(false);
    }
  };

  const handleBoostEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boostTarget) return;
    const phoneCheck = validatePhone(boostPhone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      setBoostStage("failed");
      setBoostStatusMsg(phoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    setBoosting(true);
    setActionErr("");
    setActionMsg("");
    setBoostStatusMsg("");
    try {
      const res = await fetch("/api/promotions/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: boostTarget.id,
          packageId: boostPackage,
          phone: phoneCheck.normalized,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not start M-Pesa boost.");
      }
      setBoostCheckoutId(data.checkoutRequestId || "");
      setBoostStage("awaiting_pin");
      setBoostStatusMsg(
        data.customerMessage ||
          "M-Pesa payment prompt sent! Enter your PIN on your phone to activate promotion."
      );
    } catch (err) {
      setBoostStage("failed");
      setBoostStatusMsg(err instanceof Error ? err.message : "Boost failed");
    } finally {
      setBoosting(false);
    }
  };

  const filteredAttendees = useMemo(() => {
    return attendees.filter((a) => {
      const matchEvent = selectedEvent === "All" || a.event === selectedEvent;
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.receipt.toLowerCase().includes(q) ||
        a.tier.toLowerCase().includes(q);
      return matchEvent && matchSearch;
    });
  }, [attendees, selectedEvent, searchQuery]);

  const totalGross = useMemo(() => {
    if (grossRevenueStat !== null) {
      if (selectedEvent === "All") return grossRevenueStat;
      const targetEv = events.find((e) => e.title === selectedEvent);
      return targetEv ? grossByEventStat[targetEv.id] || 0 : 0;
    }
    return 0;
  }, [grossRevenueStat, grossByEventStat, selectedEvent, events]);

  const checkedInCount = useMemo(() => {
    return filteredAttendees.filter((a) => a.status === "used").length;
  }, [filteredAttendees]);

  const displayedTiers = useMemo(() => {
    const relevantEvents =
      selectedEvent === "All"
        ? events
        : events.filter((e) => e.title === selectedEvent);
    return relevantEvents.flatMap((e) =>
      (e.ticket_tiers || []).map((t) => ({ ...t, eventTitle: e.title }))
    );
  }, [events, selectedEvent]);

  const exportCSV = () => {
    const headers = [
      "Ticket Code",
      "Name",
      "Phone",
      "Event",
      "Tier",
      "Amount (KES)",
      "M-Pesa Receipt",
      "Status",
      "Date",
    ];
    const rows = filteredAttendees.map((a) => [
      a.code,
      `"${a.name}"`,
      a.phone,
      `"${a.event}"`,
      `"${a.tier}"`,
      a.amount,
      a.receipt,
      a.status,
      `"${formatDate(a.date)}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute(
      "download",
      `ticketprom_attendees_${selectedEvent.toLowerCase().replace(/\s+/g, "_")}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      <Navbar />
      <main className="pt-24 sm:pt-28 pb-20 min-h-screen px-4 sm:px-6 max-w-7xl mx-auto bg-[var(--bg)] text-[var(--ink)]">
        <div className="mb-4">
          <BackButton fallbackHref="/" label="Back to home" />
        </div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1
              className="text-3xl sm:text-4xl font-extrabold tracking-tight"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              Ticket Sales &amp; Gate Check-In
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="btn-gradient text-sm"
            >
              <PlusCircle className="w-4 h-4" />
              List New Event
            </button>
            <Link href="/#sponsors" className="btn ghost text-sm">
              Apply for Sponsors
            </Link>
            <Link href="/scanner" className="btn ghost text-sm">
              Gate Scanner
            </Link>
            <button onClick={exportCSV} className="btn ghost text-sm">
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="btn ghost text-sm"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        {(createMsg || actionMsg) && (
          <div className="mb-6 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            {actionMsg || createMsg}
          </div>
        )}
        {actionErr && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold">
            {actionErr}
          </div>
        )}

        {/* Workspace Section Tabs */}
        <div className="flex flex-wrap gap-2 mb-4">
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "events", label: `Events (${events.length})` },
              { id: "promos", label: `Promos (${promoCodes.length + affiliates.length})` },
              { id: "staff", label: `Gate Staff (${staff.length})` },
              { id: "payouts", label: "Payouts & Sponsors" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`chip !text-xs !py-1.5 !px-4 transition-all ${
                activeTab === tab.id ? "on" : ""
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Event Filter Chips */}
        <div className="flex flex-wrap gap-2 mb-8">
          {["All", ...events.map((e) => e.title)].map((evt) => (
            <button
              key={evt}
              type="button"
              aria-pressed={selectedEvent === evt}
              onClick={() => setSelectedEvent(evt)}
              className={`chip !text-xs !py-1.5 !px-4 transition-all ${
                selectedEvent === evt ? "on" : ""
              }`}
            >
              {evt}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="panel p-10 text-center text-sm text-[var(--mute)]">
            Loading live sales data…
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <div className="panel !p-5">
                <span className="text-xs uppercase tracking-wider text-[var(--mute)]">
                  Gross Ticket Revenue
                </span>
                <div
                  className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] mt-2"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {formatKES(totalGross)}
                </div>
                <span className="text-xs text-emerald-400 mt-1 inline-block">
                  {netRevenueStat !== null && selectedEvent === "All"
                    ? `Net: ${formatKES(netRevenueStat)}`
                    : "Settled"}
                </span>
              </div>

              <div className="panel !p-5">
                <span className="text-xs uppercase tracking-wider text-[var(--mute)]">
                  Tickets Issued
                </span>
                <div
                  className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] mt-2"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {filteredAttendees.length}
                </div>
                <span className="text-xs text-[var(--mute)] mt-1 inline-block">
                  {events.length} event{events.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="panel !p-5">
                <span className="text-xs uppercase tracking-wider text-[var(--mute)]">
                  Gate Check-In
                </span>
                <div
                  className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] mt-2"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {checkedInCount} / {filteredAttendees.length}
                </div>
                <span className="text-xs text-[var(--mute)] mt-1 inline-block">
                  {Math.round(
                    (checkedInCount / Math.max(1, filteredAttendees.length)) *
                      100
                  )}
                  % checked in
                </span>
              </div>

              <div className="panel !p-5">
                <span className="text-xs uppercase tracking-wider text-[var(--mute)]">
                  Promotions
                </span>
                <div
                  className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] mt-2"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {events.filter((e) => e.promo_level > 0).length}
                </div>
                <span className="text-xs text-[var(--a)] mt-1 inline-block">
                  Active
                </span>
              </div>
            </div>

            {activeTab === "overview" && (
              <>
                {funnelStats && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                    <div className="panel !p-4">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">
                        M-Pesa Conversion
                      </span>
                      <div className="text-xl font-extrabold mt-1 font-mono text-[var(--b)]">
                        {Math.round(
                          (funnelStats.paidOrders /
                            Math.max(1, funnelStats.paidOrders + funnelStats.abandonedOrders)) *
                            100
                        )}
                        %
                      </div>
                      <div className="text-[11px] text-[var(--mute)]">
                        {funnelStats.paidOrders} / {funnelStats.paidOrders + funnelStats.abandonedOrders} paid
                      </div>
                    </div>
                    <div className="panel !p-4">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">
                        Abandoned Checkout
                      </span>
                      <div className="text-xl font-extrabold mt-1 font-mono text-[var(--a)]">
                        {formatKES(funnelStats.abandonedKes)}
                      </div>
                      <div className="text-[11px] text-[var(--mute)]">
                        {funnelStats.abandonedOrders} incomplete
                      </div>
                    </div>
                    <div className="panel !p-4">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">
                        Recovery Sent
                      </span>
                      <div className="text-xl font-extrabold mt-1 font-mono">
                        {funnelStats.recoveryNudgesSent}
                      </div>
                    </div>
                    <div className="panel !p-4">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">
                        Waitlist Demand
                      </span>
                      <div className="text-xl font-extrabold mt-1 font-mono">
                        {funnelStats.waitlistLeads}
                      </div>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
                {/* Tier Capacity */}
                <div className="panel lg:col-span-1">
                  <h3
                    className="text-lg font-bold mb-4"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    Tier Capacity Breakdown
                  </h3>
                  <div className="space-y-4">
                    {displayedTiers.map((t, idx) => {
                      const left = Math.max(0, t.capacity - t.sold - t.reserved);
                      const pct =
                        t.capacity > 0 ? Math.round((t.sold / t.capacity) * 100) : 0;
                      return (
                        <div key={t.id || `${t.eventTitle}-${t.name}-${idx}`}>
                          <div className="flex justify-between text-xs mb-1 gap-2">
                            <b className="truncate">
                              {t.name}{" "}
                              <span className="font-normal text-[var(--mute)]">
                                ({t.eventTitle})
                              </span>
                            </b>
                            <span className="whitespace-nowrap">
                              {left} left / {t.sold} sold
                            </span>
                          </div>
                          <div className="w-full bg-[var(--bg)] h-2 rounded-full overflow-hidden border border-[var(--line)]">
                            <div
                              className="bg-emerald-400 h-full rounded-full"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {displayedTiers.length === 0 && (
                      <p className="text-xs text-[var(--mute)]">
                        No ticket tiers found for your account yet.
                      </p>
                    )}
                  </div>
                </div>

                {/* Attendee Ledger */}
                <div className="panel lg:col-span-2 overflow-hidden">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <h3
                      className="text-lg font-bold"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      Live Attendee Register
                    </h3>
                    <input
                      type="text"
                      placeholder="Search ticket code, phone, receipt…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="!py-1.5 !text-xs max-w-xs"
                    />
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                          <th className="py-2.5 px-3">Ticket</th>
                          <th className="py-2.5 px-3">Attendee</th>
                          <th className="py-2.5 px-3">Tier</th>
                          <th className="py-2.5 px-3">Amount</th>
                          <th className="py-2.5 px-3">Receipt</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]/50">
                        {filteredAttendees.map((a) => (
                          <tr
                            key={a.id}
                            className="hover:bg-white/[0.02] transition-colors"
                          >
                            <td className="py-3 px-3 font-mono font-semibold text-[var(--a)]">
                              <div>{a.code}</div>
                              {a.seatLabel && (
                                <div className="text-[10px] text-[var(--mute)]">
                                  {a.seatLabel}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-[var(--ink)]">
                                {a.name}
                              </div>
                              <div className="text-[10px] text-[var(--mute)]">
                                {a.phone}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[var(--mute)]">
                              <div>{a.tier}</div>
                              {(a.maxScans || 1) > 1 && (
                                <div className="text-[10px]">
                                  Scans: {a.scansUsed || 0}/{a.maxScans}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-semibold text-[var(--ink)]">
                              {formatKES(a.amount)}
                            </td>
                            <td className="py-3 px-3 font-mono text-[var(--mute)]">
                              {a.receipt}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  a.status === "used"
                                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                                    : a.status === "void"
                                    ? "bg-red-950 text-red-300 border border-red-800"
                                    : "bg-teal-950 text-teal-300 border border-teal-800"
                                }`}
                              >
                                {a.status === "used"
                                  ? "Admitted"
                                  : a.status === "void"
                                  ? "Void"
                                  : "Active"}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <Link
                                href={`/tickets/${a.code}`}
                                className="text-[var(--a)] hover:underline font-medium"
                              >
                                View Pass →
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {filteredAttendees.length === 0 && (
                      <p className="text-center text-xs text-[var(--mute)] py-6">
                        No matching ticket transactions yet.
                      </p>
                    )}
                  </div>
                </div>
              </div>
              </>
            )}

            {activeTab === "events" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                {events.map((ev) => (
                  <div key={ev.id} className="panel !p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-extrabold">{ev.title}</h3>
                        <p className="text-xs text-[var(--mute)]">
                          {ev.category} • {ev.venue} • {formatDate(ev.starts_at)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="chip !text-[10px] !py-0.5 !px-2.5 uppercase">
                          {ev.status}
                        </span>
                        <span className="chip !text-[10px] !py-0.5 !px-2.5 uppercase">
                          {(ev.event_format || "in_person").replace("_", " ")}
                        </span>
                      </div>
                    </div>
                    {ev.rejection_reason && ev.status === "rejected" && (
                      <p className="text-xs text-red-500 font-semibold">
                        Admin Note: {ev.rejection_reason}
                      </p>
                    )}
                    <div className="text-xs text-[var(--mute)] space-y-1">
                      {(ev.ticket_tiers || []).map((t, i) => (
                        <div key={t.id || i} className="flex justify-between">
                          <span>
                            {t.name} ({t.tier_type || "general"}
                            {(t.max_scans || 1) > 1 ? ` · ${t.max_scans}d` : ""})
                          </span>
                          <span className="font-mono">
                            {formatKES(t.price_kes)} · {t.sold}/{t.capacity}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--line)]">
                      <button
                        type="button"
                        onClick={() => openEditEvent(ev)}
                        className="btn ghost !text-xs !py-1.5 !px-3"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Event &amp; Tiers
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBoostTarget(ev);
                          setActionErr("");
                        }}
                        className="btn ghost !text-xs !py-1.5 !px-3"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Boost ({ev.promo_level > 0 ? `Lv ${ev.promo_level}` : "Promote"})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyPromoBlast(ev)}
                        className="btn ghost !text-xs !py-1.5 !px-3"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Copy WhatsApp Blast
                      </button>
                      {(funnelStats?.waitlistByEvent?.[ev.id] || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handleNotifyWaitlist(ev)}
                          className="btn ghost !text-xs !py-1.5 !px-3 !text-[var(--b)]"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          Alert Waitlist ({funnelStats?.waitlistByEvent?.[ev.id]})
                        </button>
                      )}
                      {ev.slug && (
                        <Link
                          href={`/events/${ev.slug}`}
                          className="btn ghost !text-xs !py-1.5 !px-3"
                        >
                          Public Page →
                        </Link>
                      )}
                      {(ev.ticket_tiers || []).reduce((s, t) => s + (t.sold || 0), 0) === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteEvent(ev)}
                          className="btn ghost !text-xs !py-1.5 !px-3 !text-red-500 hover:!border-red-500/60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {events.length === 0 && (
                  <div className="panel md:col-span-2 text-center text-xs text-[var(--mute)] py-10">
                    No events under your organizer account yet. Click &ldquo;List New Event&rdquo; to create one.
                  </div>
                )}
              </div>
            )}

            {activeTab === "promos" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                {/* Promo Codes */}
                <div className="panel space-y-4">
                  <div className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-[var(--a)]" />
                    <h3 className="text-base font-bold">Discount Promo Codes</h3>
                  </div>
                  <form onSubmit={handleCreatePromo} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <select
                      required
                      value={promoForm.eventId}
                      onChange={(e) => setPromoForm({ ...promoForm, eventId: e.target.value })}
                    >
                      <option value="">Select event…</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Promo Code"
                      value={promoForm.code}
                      onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                    />
                    <select
                      value={promoForm.discountType}
                      onChange={(e) =>
                        setPromoForm({
                          ...promoForm,
                          discountType: e.target.value as "percent" | "fixed_kes",
                        })
                      }
                    >
                      <option value="percent">% Discount</option>
                      <option value="fixed_kes">Fixed KES Off</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      required
                      placeholder="Value"
                      value={promoForm.discountValue}
                      onChange={(e) => setPromoForm({ ...promoForm, discountValue: e.target.value })}
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Max Uses (optional)"
                      value={promoForm.maxUses}
                      onChange={(e) => setPromoForm({ ...promoForm, maxUses: e.target.value })}
                    />
                    <button type="submit" className="btn !text-xs justify-center">
                      Create Promo Code
                    </button>
                  </form>
                  <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                    {promoCodes.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)]"
                      >
                        <div>
                          <b className="font-mono text-[var(--a)]">{p.code}</b>{" "}
                          <span className="text-[var(--mute)]">
                            ({p.discount_type === "fixed_kes" ? formatKES(p.discount_value) : `${p.discount_value}%`} off) · {p.used_count}
                            {p.max_uses ? `/${p.max_uses}` : ""} used
                          </span>
                          <div className="text-[10px] text-[var(--mute)]">{p.events?.title}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTogglePromo(p.id, "promo", !p.is_active)}
                          className="chip !text-[10px] !py-1 !px-2.5"
                        >
                          {p.is_active ? "Active" : "Paused"}
                        </button>
                      </div>
                    ))}
                    {promoCodes.length === 0 && (
                      <p className="text-[var(--mute)]">No promo codes yet.</p>
                    )}
                  </div>
                </div>

                {/* Affiliates */}
                <div className="panel space-y-4">
                  <div className="flex items-center gap-2">
                    <Copy className="w-4 h-4 text-[var(--a)]" />
                    <h3 className="text-base font-bold">Promoter &amp; Affiliate Tracking</h3>
                  </div>
                  <form onSubmit={handleCreateAffiliate} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <select
                      required
                      value={affForm.eventId}
                      onChange={(e) => setAffForm({ ...affForm, eventId: e.target.value })}
                    >
                      <option value="">Select event…</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Referral Code"
                      value={affForm.code}
                      onChange={(e) => setAffForm({ ...affForm, code: e.target.value.toUpperCase() })}
                    />
                    <input
                      required
                      placeholder="Promoter Name"
                      value={affForm.promoterName}
                      onChange={(e) => setAffForm({ ...affForm, promoterName: e.target.value })}
                    />
                    <input
                      type="number"
                      min={0}
                      max={50}
                      required
                      placeholder="Commission %"
                      value={affForm.commissionPct}
                      onChange={(e) => setAffForm({ ...affForm, commissionPct: e.target.value })}
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Phone"
                      value={affForm.promoterPhone}
                      onChange={(e) => setAffForm({ ...affForm, promoterPhone: e.target.value })}
                    />
                    <button type="submit" className="btn !text-xs justify-center">
                      Create Affiliate Link
                    </button>
                  </form>
                  <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                    {affiliates.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)]"
                      >
                        <div>
                          <b className="font-mono">{a.code}</b> ({a.promoter_name || a.code}) · {a.commission_pct}%
                          <div className="text-[10px] text-[var(--mute)]">
                            {a.uses_count} sales · {formatKES(a.revenue_kes)} · ?ref={a.code}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-pressed={a.is_active}
                          onClick={() => handleTogglePromo(a.id, "affiliate", !a.is_active)}
                          className={`chip !min-h-0 !text-[10px] !py-1 !px-2.5 ${a.is_active ? "on" : ""}`}
                        >
                          {a.is_active ? "Active" : "Paused"}
                        </button>
                      </div>
                    ))}
                    {affiliates.length === 0 && (
                      <p className="text-[var(--mute)]">No promoter links yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "staff" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                <div className="panel space-y-4">
                  <div className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[var(--a)]" />
                    <h3 className="text-base font-bold">Assign Gate Scanner Staff</h3>
                  </div>
                  <form onSubmit={handleAssignStaff} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <select
                      required
                      value={staffForm.eventId}
                      onChange={(e) => setStaffForm({ ...staffForm, eventId: e.target.value })}
                    >
                      <option value="">Select event…</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                      ))}
                    </select>
                    <input
                      type="email"
                      required
                      placeholder="Your email"
                      value={staffForm.email}
                      onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    />
                    <input
                      placeholder="Full Name"
                      value={staffForm.fullName}
                      onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                    />
                    <PasswordInput
                      placeholder="Temporary Password (optional)"
                      value={staffForm.password}
                      onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                    />
                    <input
                      placeholder="Gate Name"
                      value={staffForm.gateName}
                      onChange={(e) => setStaffForm({ ...staffForm, gateName: e.target.value })}
                    />
                    <button type="submit" className="btn !text-xs justify-center">
                      Assign Gate Staff
                    </button>
                  </form>
                  <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                    {staff.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)]"
                      >
                        <div>
                          <b>{s.profiles?.full_name || s.profiles?.email || "Staff"}</b> · {s.gate_name}
                          <div className="text-[10px] text-[var(--mute)]">
                            {s.events?.title} ({s.role})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleStaff(s.id, !s.is_active)}
                          className="chip !text-[10px] !py-1 !px-2.5"
                        >
                          {s.is_active ? "Enabled" : "Disabled"}
                        </button>
                      </div>
                    ))}
                    {staff.length === 0 && (
                      <p className="text-[var(--mute)]">No gate staff assigned yet.</p>
                    )}
                  </div>
                </div>

                <div className="panel space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-[var(--a)]" />
                      <h3 className="text-base font-bold">Live Gate Check-In Monitor</h3>
                    </div>
                    <Link href="/scanner" className="text-xs text-[var(--a)] hover:underline">
                      Open Scanner →
                    </Link>
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                    {recentScans.map((scan) => (
                      <div
                        key={scan.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)]"
                      >
                        <div>
                          <b className="font-mono">{scan.tickets?.code || "PASS"}</b> ·{" "}
                          <span className="uppercase font-semibold">{scan.result}</span>
                          {scan.offline_synced && (
                            <span className="ml-1.5 text-[10px] text-amber-500">offline sync</span>
                          )}
                          <div className="text-[10px] text-[var(--mute)]">
                            {scan.events?.title} · {scan.gate_name}
                          </div>
                        </div>
                        <span className="text-[10px] text-[var(--mute)]">
                          {formatDate(scan.scanned_at)}
                        </span>
                      </div>
                    ))}
                    {recentScans.length === 0 && (
                      <p className="text-[var(--mute)]">No gate scans recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "payouts" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                <div className="panel space-y-4">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[var(--a)]" />
                    <h3 className="text-base font-bold">Event Settlement Balances</h3>
                  </div>
                  <div className="space-y-2 text-xs">
                    {payoutSummaries.map((p) => (
                      <div
                        key={p.eventId}
                        className="p-3 rounded-lg border border-[var(--line)] space-y-1"
                      >
                        <div className="flex justify-between font-bold">
                          <span>{p.eventTitle}</span>
                          <span className="text-emerald-500">Net Balance: {formatKES(p.netBalanceKes)}</span>
                        </div>
                        <div className="text-[var(--mute)] flex flex-wrap gap-3">
                          <span>Gross: {formatKES(p.grossKes)}</span>
                          <span>Platform Fee: {formatKES(p.feeKes)}</span>
                          <span>Paid Out: {formatKES(p.paidOutKes)}</span>
                        </div>
                      </div>
                    ))}
                    {payoutSummaries.length === 0 && (
                      <p className="text-[var(--mute)]">No paid ticket revenue recorded yet.</p>
                    )}
                  </div>
                  {payouts.length > 0 && (
                    <div className="pt-3 border-t border-[var(--line)] space-y-2 text-xs">
                      <h4 className="font-bold">Disbursement History</h4>
                      {payouts.map((po) => (
                        <div key={po.id} className="flex justify-between">
                          <span>
                            {po.events?.title} ({po.payout_phone}) · {po.status}
                          </span>
                          <span className="font-mono font-bold">{formatKES(po.net_kes)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="panel space-y-4">
                  <h3 className="text-base font-bold">Brand Sponsorship Requests</h3>
                  <div className="space-y-2 text-xs">
                    {sponsorships.map((sp) => (
                      <div
                        key={sp.id}
                        className="p-3 rounded-lg border border-[var(--line)] flex items-center justify-between gap-2"
                      >
                        <div>
                          <b>{sp.event_title}</b>
                          <div className="text-[var(--mute)]">
                            Target: {formatKES(sp.target_amount_kes)}
                            {sp.matched_sponsor ? ` · Matched: ${sp.matched_sponsor}` : ""}
                          </div>
                        </div>
                        <span className="chip !text-[10px] !py-0.5 !px-2.5 uppercase">
                          {sp.status}
                        </span>
                      </div>
                    ))}
                    {sponsorships.length === 0 && (
                      <p className="text-[var(--mute)]">
                        No sponsorship requests submitted yet. Use &ldquo;Apply for Sponsors&rdquo; above to pitch Kenyan brands.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="panel !p-6 w-full max-w-lg relative my-8">
            <div className="kenya-ribbon rounded-full mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2
                className="text-xl font-extrabold"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                List New Event
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-transparent text-[var(--ink)] flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateEvent} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs text-[var(--mute)]">Event Name</label>
                  <button
                    type="button"
                    onClick={handleAiFillCreateEvent}
                    disabled={aiDrafting}
                    className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[11px]"
                  >
                    {aiDrafting ? "✨ Drafting…" : "✨ AI Fill Copy & Tiers"}
                  </button>
                </div>
                <input
                  required
                  maxLength={80}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Nairobi Sunset Live"
                />
                {aiCreateCaption && (
                  <p className="mt-1.5 text-[11px] text-emerald-600 dark:text-emerald-300">
                    Promo draft: {aiCreateCaption}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">Category</label>
                  <select value={newCat} onChange={(e) => setNewCat(e.target.value)}>
                    {Object.keys(EVENT_CATEGORIES).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">County</label>
                  <select value={newCounty} onChange={(e) => setNewCounty(e.target.value)}>
                    {KENYAN_COUNTIES.filter((c) => c !== "All Counties").map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">Start Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">End Date &amp; Time (optional)</label>
                  <input
                    type="datetime-local"
                    value={newEndsAt}
                    onChange={(e) => setNewEndsAt(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Venue</label>
                <input
                  required
                  maxLength={120}
                  value={newVenue}
                  onChange={(e) => setNewVenue(e.target.value)}
                  placeholder="Carnivore Grounds, Nairobi"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-[var(--mute)]">Ticket Tiers</label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewTiers([
                        ...newTiers,
                        { name: "VIP", price: "3500", capacity: "100" },
                      ])
                    }
                    className="chip !text-[11px] !py-1 !px-3"
                  >
                    + Add Tier
                  </button>
                </div>
                {newTiers.map((t, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                    <input
                      required
                      placeholder="Tier Name"
                      value={t.name}
                      onChange={(e) => {
                        const next = [...newTiers];
                        next[idx] = { ...t, name: e.target.value };
                        setNewTiers(next);
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="Price KES"
                      value={t.price}
                      onChange={(e) => {
                        const next = [...newTiers];
                        next[idx] = { ...t, price: e.target.value };
                        setNewTiers(next);
                      }}
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        required
                        placeholder="Qty"
                        value={t.capacity}
                        onChange={(e) => {
                          const next = [...newTiers];
                          next[idx] = { ...t, capacity: e.target.value };
                          setNewTiers(next);
                        }}
                      />
                      {newTiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setNewTiers(newTiers.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg border border-red-500/40 text-red-500"
                          aria-label="Remove tier"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">Event Format</label>
                  <select
                    value={newFormat}
                    onChange={(e) =>
                      setNewFormat(e.target.value as "in_person" | "online" | "hybrid")
                    }
                  >
                    <option value="in_person">In-Person Venue</option>
                    <option value="online">Online Livestream</option>
                    <option value="hybrid">Hybrid (Venue + Online)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">Platform Fee Mode</label>
                  <select
                    value={newFeeMode}
                    onChange={(e) =>
                      setNewFeeMode(e.target.value as "pass_to_buyer" | "absorb")
                    }
                  >
                    <option value="pass_to_buyer">Buyer Pays Fee</option>
                    <option value="absorb">Absorb Fee (0% Buyer Fee)</option>
                  </select>
                </div>
              </div>
              {newFormat !== "in_person" && (
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">
                    Private Stream URL (sent to paid buyers)
                  </label>
                  <input
                    type="url"
                    value={newStreamUrl}
                    onChange={(e) => setNewStreamUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Gate Instructions (optional)
                </label>
                <input
                  value={newGateInstructions}
                  onChange={(e) => setNewGateInstructions(e.target.value)}
                  placeholder="Gates open 4:00 PM · Present QR at main entrance"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">
                    Poster Image (optional)
                  </label>
                  <input
                    value={newPosterUrl}
                    onChange={(e) => setNewPosterUrl(e.target.value)}
                    placeholder="https://... or upload"
                  />
                </div>
                <label className="btn ghost !text-xs cursor-pointer justify-center w-full">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingNewPoster ? "Uploading Poster…" : "Upload Poster"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => handleUploadNewMedia(e.target.files?.[0], "poster")}
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs text-[var(--mute)] mb-1">
                    Custom Background Video (optional)
                  </label>
                  <input
                    type="url"
                    value={newBgVideoUrl}
                    onChange={(e) => setNewBgVideoUrl(e.target.value)}
                    placeholder="Video URL (optional)"
                  />
                </div>
                <label className="btn ghost !text-xs cursor-pointer justify-center w-full">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingNewBgVideo ? "Uploading Video…" : "Upload Background Video"}
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/ogg,video/quicktime"
                    className="hidden"
                    onChange={(e) => handleUploadNewMedia(e.target.files?.[0], "video")}
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Promotional Video URL (optional)
                </label>
                <input
                  type="url"
                  value={newPromoVideoUrl}
                  onChange={(e) => setNewPromoVideoUrl(e.target.value)}
                  placeholder="Promotional Video URL (optional)"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Event Description</label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Lineup, dress code, parking, and gate hours."
                />
              </div>
              {createErr && (
                <p className="text-xs text-[var(--a)] font-semibold">{createErr}</p>
              )}
              <button
                type="submit"
                disabled={creating}
                className="btn w-full justify-center font-bold"
              >
                {creating ? "Publishing Event…" : "Publish Event Live"}
              </button>
            </form>
          </div>
        </div>
      )}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="panel !p-6 w-full max-w-2xl relative my-8 max-h-[90vh] overflow-y-auto">
            <div className="kenya-ribbon rounded-full mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2
                className="text-xl font-extrabold"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                Edit Event &amp; Ticket Tiers
              </h2>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-transparent text-[var(--ink)] flex items-center justify-center cursor-pointer"
                aria-label="Close edit modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--mute)] mb-1">Title</label>
                  <input
                    required
                    value={editingEvent.title}
                    onChange={(e) =>
                      setEditingEvent({ ...editingEvent, title: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[var(--mute)] mb-1">Format</label>
                  <select
                    value={editingEvent.event_format || "in_person"}
                    onChange={(e) =>
                      setEditingEvent({
                        ...editingEvent,
                        event_format: e.target.value as "in_person" | "online" | "hybrid",
                      })
                    }
                  >
                    <option value="in_person">In-Person</option>
                    <option value="online">Online Livestream</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--mute)] mb-1">
                    Platform Fee Mode
                  </label>
                  <select
                    value={editingEvent.fee_mode || "pass_to_buyer"}
                    onChange={(e) =>
                      setEditingEvent({
                        ...editingEvent,
                        fee_mode: e.target.value as "pass_to_buyer" | "absorb",
                      })
                    }
                  >
                    <option value="pass_to_buyer">Buyer Pays Fee (Transparent)</option>
                    <option value="absorb">Absorb Fee (0% Buyer Fee)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--mute)] mb-1">Venue</label>
                  <input
                    required
                    value={editingEvent.venue}
                    onChange={(e) =>
                      setEditingEvent({ ...editingEvent, venue: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[var(--mute)] mb-1">
                    Private Stream URL (online/hybrid buyers only)
                  </label>
                  <input
                    type="url"
                    placeholder="https://meet.example.com/..."
                    value={editingEvent.stream_url || ""}
                    onChange={(e) =>
                      setEditingEvent({ ...editingEvent, stream_url: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-[var(--mute)] mb-1">Poster URL</label>
                  <input
                    value={editingEvent.poster_url || ""}
                    onChange={(e) =>
                      setEditingEvent({ ...editingEvent, poster_url: e.target.value })
                    }
                    placeholder="https://..."
                  />
                </div>
                <div>
                  <label className="btn ghost !text-xs cursor-pointer justify-center w-full">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingPoster ? "Uploading Poster…" : "Upload Poster Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => handleUploadPoster(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[var(--mute)] mb-1">
                  Promotional Video URL (YouTube, Vimeo, or MP4)
                </label>
                <input
                  type="url"
                  value={editingEvent.promo_video_url || ""}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      promo_video_url: e.target.value,
                    })
                  }
                  placeholder="https://youtube.com/watch?v=... or https://.../promo.mp4"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-[var(--mute)] mb-1">
                    Custom Background Video URL (MP4/WebM)
                  </label>
                  <input
                    type="url"
                    value={editingEvent.background_video_url || ""}
                    onChange={(e) =>
                      setEditingEvent({
                        ...editingEvent,
                        background_video_url: e.target.value,
                      })
                    }
                    placeholder="Video URL (optional)"
                  />
                </div>
                <div>
                  <label className="btn ghost !text-xs cursor-pointer justify-center w-full">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingBgVideo ? "Uploading Video…" : "Upload Background Video"}
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/quicktime"
                      className="hidden"
                      onChange={(e) => handleUploadBgVideo(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-[var(--mute)] mb-1">Gate Instructions</label>
                <input
                  value={editingEvent.gate_instructions || ""}
                  onChange={(e) =>
                    setEditingEvent({
                      ...editingEvent,
                      gate_instructions: e.target.value,
                    })
                  }
                  placeholder="Doors open 6:00 PM · Present digital QR pass at Gate A"
                />
              </div>

              <div className="pt-2 border-t border-[var(--line)] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Ticket Tiers</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditTiers([
                        ...editTiers,
                        {
                          name: "VIP",
                          price_kes: 2500,
                          capacity: 100,
                          sold: 0,
                          reserved: 0,
                          tier_type: "vip",
                          tickets_per_unit: 1,
                          max_scans: 1,
                          group_discount_min_qty: null,
                          group_discount_pct: 0,
                        },
                      ])
                    }
                    className="chip !text-[11px] !py-1 !px-3"
                  >
                    + Add Tier
                  </button>
                </div>

                {editTiers.map((tier, idx) => (
                  <div
                    key={tier.id || `new-${idx}`}
                    className="p-3 rounded-xl border border-[var(--line)] space-y-2"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        required
                        placeholder="Tier Name"
                        value={tier.name}
                        onChange={(e) => {
                          const next = [...editTiers];
                          next[idx] = { ...tier, name: e.target.value };
                          setEditTiers(next);
                        }}
                      />
                      <input
                        type="number"
                        min={0}
                        required
                        placeholder="Price KES"
                        value={tier.price_kes}
                        onChange={(e) => {
                          const next = [...editTiers];
                          next[idx] = { ...tier, price_kes: Number(e.target.value) || 0 };
                          setEditTiers(next);
                        }}
                      />
                      <input
                        type="number"
                        min={Math.max(1, tier.sold || 1)}
                        required
                        placeholder="Capacity"
                        value={tier.capacity}
                        onChange={(e) => {
                          const next = [...editTiers];
                          next[idx] = { ...tier, capacity: Number(e.target.value) || 1 };
                          setEditTiers(next);
                        }}
                      />
                      <select
                        value={tier.tier_type || "general"}
                        onChange={(e) => {
                          const next = [...editTiers];
                          next[idx] = { ...tier, tier_type: e.target.value };
                          setEditTiers(next);
                        }}
                      >
                        <option value="general">General</option>
                        <option value="early_bird">Early Bird</option>
                        <option value="vip">VIP</option>
                        <option value="group">Group Bundle</option>
                        <option value="reserved_seat">Reserved Seat</option>
                        <option value="multi_day">Multi-Day</option>
                        <option value="transport">Transport</option>
                        <option value="online">Online Access</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">Passes/Unit</span>
                        <input
                          type="number"
                          min={1}
                          value={tier.tickets_per_unit || 1}
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              tickets_per_unit: Math.max(1, Number(e.target.value) || 1),
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">Max Scans (Days)</span>
                        <input
                          type="number"
                          min={1}
                          value={tier.max_scans || 1}
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              max_scans: Math.max(1, Number(e.target.value) || 1),
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">Group Min Qty</span>
                        <input
                          type="number"
                          min={2}
                          placeholder="None"
                          value={tier.group_discount_min_qty || ""}
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              group_discount_min_qty: e.target.value
                                ? Number(e.target.value)
                                : null,
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <span className="text-[10px] text-[var(--mute)]">Group % Off</span>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={tier.group_discount_pct || 0}
                            onChange={(e) => {
                              const next = [...editTiers];
                              next[idx] = {
                                ...tier,
                                group_discount_pct: Number(e.target.value) || 0,
                              };
                              setEditTiers(next);
                            }}
                          />
                        </div>
                        {tier.sold === 0 && editTiers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (tier.id) {
                                setDeleteTierIds([...deleteTierIds, tier.id]);
                              }
                              setEditTiers(editTiers.filter((_, i) => i !== idx));
                            }}
                            className="p-2 rounded-lg border border-red-500/40 text-red-500"
                            aria-label="Remove tier"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">
                          Anchor / Gate Price (optional)
                        </span>
                        <input
                          type="number"
                          min={0}
                          placeholder="Anchor Price (optional)"
                          value={tier.compare_at_price_kes || ""}
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              compare_at_price_kes: e.target.value
                                ? Number(e.target.value)
                                : null,
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">
                          Conversion Badge (optional)
                        </span>
                        <input
                          type="text"
                          maxLength={32}
                          placeholder="Conversion Badge (optional)"
                          value={tier.badge_text || ""}
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              badge_text: e.target.value,
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--mute)]">
                          Sales Deadline (Countdown)
                        </span>
                        <input
                          type="datetime-local"
                          value={
                            tier.sales_end
                              ? toKenyanDateTimeLocal(tier.sales_end)
                              : ""
                          }
                          onChange={(e) => {
                            const next = [...editTiers];
                            next[idx] = {
                              ...tier,
                              sales_end: e.target.value
                                ? fromKenyanDateTimeLocal(e.target.value)
                                : null,
                            };
                            setEditTiers(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={savingEdit}
                className="btn w-full justify-center font-bold"
              >
                {savingEdit ? "Saving Changes…" : "Save Event & Tiers"}
              </button>
            </form>
          </div>
        </div>
      )}

      {boostTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="panel !p-6 w-full max-w-md relative">
            <div className="kenya-ribbon rounded-full mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-extrabold">Boost {boostTarget.title}</h2>
              <button
                type="button"
                onClick={() => {
                  setBoostTarget(null);
                  setBoostCheckoutId("");
                  setBoostStage("idle");
                  setBoostStatusMsg("");
                }}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-transparent text-[var(--ink)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {boostStage === "awaiting_pin" ? (
              <div className="text-center space-y-4 py-2">
                <div className="mpesa-pulse-ring mx-auto" />
                <p className="text-xs text-[var(--mute)]">{boostStatusMsg}</p>
                <button
                  type="button"
                  onClick={handleVerifyBoostMpesa}
                  disabled={boostVerifyBusy}
                  className="btn-secondary w-full justify-center text-xs"
                >
                  {boostVerifyBusy ? "Checking Safaricom…" : "Verify M-Pesa Status"}
                </button>
              </div>
            ) : boostStage === "paid" ? (
              <div className="text-center space-y-3 py-2">
                <p className="text-sm font-bold text-emerald-400">{boostStatusMsg}</p>
                <button
                  type="button"
                  onClick={() => {
                    setBoostTarget(null);
                    setBoostCheckoutId("");
                    setBoostStage("idle");
                    setBoostPhone("");
                  }}
                  className="btn w-full justify-center text-xs"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleBoostEvent} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[var(--mute)] mb-1">Promotion Package</label>
                  <select
                    value={boostPackage}
                    onChange={(e) =>
                      setBoostPackage(e.target.value as "boost" | "spotlight" | "takeover")
                    }
                  >
                    <option value="boost">Feed Boost (7 days)</option>
                    <option value="spotlight">Featured Spotlight (14 days)</option>
                    <option value="takeover">Homepage Takeover (30 days)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--mute)] mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    placeholder="Phone"
                    value={boostPhone}
                    onChange={(e) => setBoostPhone(e.target.value)}
                  />
                </div>
                {boostStatusMsg && (
                  <p className="text-xs font-semibold text-red-400">{boostStatusMsg}</p>
                )}
                <button type="submit" disabled={boosting} className="btn w-full justify-center font-bold">
                  {boosting ? "Sending Prompt…" : "Pay via M-Pesa & Boost"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <Footer />
    </>
  );
}

export default function OrganizerDashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="pt-28 pb-20 min-h-screen px-4 text-center text-sm text-[var(--mute)]">
          Loading Organizer Hub…
        </main>
      }
    >
      <OrganizerDashboardContent />
    </Suspense>
  );
}
