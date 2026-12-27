"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type * as THREE from "three";
import ThemeToggle from "@/components/ui/ThemeToggle";
import BrandLogo from "@/components/ui/BrandLogo";
import SocialIcons from "@/components/ui/SocialIcons";
import PartnersMarquee from "@/components/home/PartnerLogos";
import { DEFAULT_CMS, type SiteCmsData } from "@/lib/cms";
import {
  validateHttpUrl,
  validateNumberField,
  validatePersonName,
  validatePhone,
  validateRequiredText,
  validateEmail,
} from "@/lib/form-validation";
import {
  FALLBACK_SEED_EVENTS,
  filterEndedEvents,
  EVENT_CATEGORIES,
  KENYAN_COUNTIES,
  matchesDateWindow,
  type DateWindow,
  type PublicEvent,
} from "@/lib/events-data";
import { SPONSORSHIP_CATEGORIES } from "@/lib/sponsorships";
import { sanitizeUrl } from "@/lib/sanitize";

interface AuthProfileState {
  id: string;
  email?: string;
  fullName?: string | null;
  organizationName?: string | null;
  role: string;
}

interface OrganizerEventSummary {
  id: string;
  title: string;
  slug?: string;
}

export default function PulseExactApp({
  cms = DEFAULT_CMS,
  initialEvents,
  dataSource,
}: {
  cms?: SiteCmsData;
  initialEvents?: PublicEvent[];
  dataSource?: "supabase" | "memory";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const toastRef = useRef<(m: string) => void>(() => {});
  const isOrganizerReadyRef = useRef(false);
  const organizerEventsRef = useRef<OrganizerEventSummary[]>([]);

  // Organizer Auth State for scoping #promote to the organizer's own events
  const [authUser, setAuthUser] = useState<AuthProfileState | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [organizerEvents, setOrganizerEvents] = useState<OrganizerEventSummary[]>([]);
  const [activeNavHref, setActiveNavHref] = useState<string | null>(null);

  // Get Sponsors Application State
  const [spTitle, setSpTitle] = useState("");
  const [spCat, setSpCat] = useState("Music");
  const [spCounty, setSpCounty] = useState("Nairobi");
  const [spVenue, setSpVenue] = useState("");
  const [spDate, setSpDate] = useState("");
  const [spAttendance, setSpAttendance] = useState("500");
  const [spAmount, setSpAmount] = useState("250000");
  const [spPreferred, setSpPreferred] = useState<string[]>([
    "Beverage & Hospitality",
    "Telecom & Mobile Money",
  ]);
  const [spContactName, setSpContactName] = useState("");
  const [spContactPhone, setSpContactPhone] = useState("");
  const [spContactEmail, setSpContactEmail] = useState("");
  const [spDeckUrl, setSpDeckUrl] = useState("");
  const [spPitch, setSpPitch] = useState("");
  const [spBusy, setSpBusy] = useState(false);
  const [spDoneMsg, setSpDoneMsg] = useState("");
  const [spCheckoutId, setSpCheckoutId] = useState("");
  const [spVerifyBusy, setSpVerifyBusy] = useState(false);

  const handleVerifySponsorMpesa = async () => {
    if (!spCheckoutId || spVerifyBusy) return;
    setSpVerifyBusy(true);
    try {
      const vRes = await fetch("/api/orders/verify-mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRequestId: spCheckoutId }),
      });
      if (vRes.ok) {
        const vData = await vRes.json();
        if (vData.status === "paid") {
          setSpCheckoutId("");
          setSpDoneMsg(
            "Pitch confirmed. Our partnerships team reviews brand fit and responds within 48 hours."
          );
          toastRef.current("Sponsorship pitch confirmed.");
        } else if (vData.status === "failed") {
          setSpCheckoutId("");
          setSpDoneMsg(
            vData.message ||
              "Confirmation on your phone was not completed. Please submit again to resend."
          );
        }
      }
    } finally {
      setSpVerifyBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (!active) return;
        if (data?.user && data?.profile) {
          const prof: AuthProfileState = {
            id: data.user.id,
            email: data.user.email,
            fullName: data.profile.full_name,
            organizationName: data.profile.organization_name,
            role: data.profile.role,
          };
          setAuthUser(prof);

          if (prof.role === "organizer" || prof.role === "admin") {
            const dashRes = await fetch("/api/dashboard").catch(() => null);
            const dashData = dashRes?.ok ? await dashRes.json() : null;
            if (active && dashData?.success && Array.isArray(dashData.events)) {
              const evs = (dashData.events as OrganizerEventSummary[]).map((ev) => ({
                id: ev.id,
                title: ev.title,
                slug: ev.slug,
              }));
              setOrganizerEvents(evs);
              organizerEventsRef.current = evs;
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthLoaded(true);
      });
      return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!spCheckoutId) return;
    let cancelled = false;
    const startedAt = Date.now();
    const deadlineAt = startedAt + 5 * 60 * 1000;
    let lastVerifyAt = 0;

    const poll = setInterval(async () => {
      const now = Date.now();
      if (now >= deadlineAt) {
        setSpCheckoutId("");
        setSpDoneMsg(
          "M-Pesa payment window timed out after 5 minutes. Please submit again if needed."
        );
        return;
      }
      try {
        const res = await fetch(
          `/api/orders/status?checkoutRequestId=${encodeURIComponent(spCheckoutId)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.status === "paid") {
          setSpCheckoutId("");
          setSpDoneMsg(
            "Pitch confirmed. Our partnerships team reviews brand fit and responds within 48 hours."
          );
          toastRef.current("Sponsorship pitch confirmed.");
        } else if (data.status === "failed" || data.status === "expired") {
          setSpCheckoutId("");
          setSpDoneMsg(
            data.failureReason ||
              "Confirmation on your phone was not completed. Please submit again to resend."
          );
        } else if (now - startedAt >= 18_000 && now - lastVerifyAt >= 12_000) {
          lastVerifyAt = now;
          const vRes = await fetch("/api/orders/verify-mpesa", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkoutRequestId: spCheckoutId }),
          });
          if (vRes.ok && !cancelled) {
            const vData = await vRes.json();
            if (vData.status === "paid") {
              setSpCheckoutId("");
              setSpDoneMsg(
                "Pitch confirmed. Our partnerships team reviews brand fit and responds within 48 hours."
              );
              toastRef.current("Sponsorship pitch confirmed.");
            } else if (vData.status === "failed") {
              setSpCheckoutId("");
              setSpDoneMsg(
                vData.message ||
                  "Confirmation on your phone was not completed. Please submit again to resend."
              );
            }
          }
        }
      } catch {
        // ignore transient poll failures
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [spCheckoutId]);

  const isOrganizerReady =
    authUser?.role === "organizer" || authUser?.role === "admin";
  isOrganizerReadyRef.current = isOrganizerReady;
  organizerEventsRef.current = organizerEvents;

  const toggleSponsorCategory = (category: string) => {
    setSpPreferred((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category]
    );
  };

  const handleSponsorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const titleCheck = validateRequiredText(spTitle, { label: "Event Title", minLength: 2 });
    const venueCheck = validateRequiredText(spVenue, { label: "Venue", minLength: 2 });
    const dateCheck = validateRequiredText(spDate, { label: "Event Date", minLength: 4 });
    const attCheck = validateNumberField(spAttendance, {
      required: true,
      min: 20,
      label: "Expected Attendance",
    });
    const amtCheck = validateNumberField(spAmount, {
      required: true,
      min: 0,
      label: "Target Sponsorship",
    });
    const nameCheck = validatePersonName(spContactName, { label: "Contact Person" });
    const phoneCheck = validatePhone(spContactPhone, {
      required: true,
      allowInternational: true,
    });
    const emailCheck = validateEmail(spContactEmail, { required: true });
    const deckCheck = validateHttpUrl(spDeckUrl, {
      required: false,
      label: "Pitch Deck / Social Link",
    });
    const pitchCheck = validateRequiredText(spPitch, {
      label: "Sponsorship Pitch",
      minLength: 10,
    });

    const firstErr = [
      titleCheck,
      venueCheck,
      dateCheck,
      attCheck,
      amtCheck,
      nameCheck,
      phoneCheck,
      emailCheck,
      deckCheck,
      pitchCheck,
    ].find((r) => !r.valid)?.error;

    if (firstErr) {
      toastRef.current(firstErr);
      return;
    }

    setSpBusy(true);
    setSpDoneMsg("");
    try {
      const res = await fetch("/api/sponsorships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventTitle: spTitle,
          category: spCat,
          county: spCounty,
          venue: spVenue,
          eventDate: spDate || undefined,
          expectedAttendance: Number(spAttendance) || 0,
          targetAmountKes: Number(spAmount) || 0,
          preferredCategories: spPreferred,
          contactName: spContactName,
          contactPhone: spContactPhone,
          contactEmail: spContactEmail,
          deckUrl: spDeckUrl || undefined,
          pitch: spPitch,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not submit sponsorship request.");
      }

      setSpTitle("");
      setSpVenue("");
      setSpDate("");
      setSpDeckUrl("");
      setSpPitch("");
      if (data.checkoutRequestId) {
        setSpCheckoutId(data.checkoutRequestId);
        setSpDoneMsg(
          "Pitch submitted. Check your phone to confirm, and our partnerships team will follow up within 48 hours."
        );
        toastRef.current("Check your phone to confirm your submission.");
      } else {
        setSpDoneMsg(
          "Pitch received. Our partnerships team reviews brand fit and responds within 48 hours."
        );
        toastRef.current("Sponsorship pitch submitted.");
      }
    } catch (err) {
      toastRef.current(
        err instanceof Error ? err.message : "Failed to submit application."
      );
    } finally {
      setSpBusy(false);
    }
  };

  useEffect(() => {
    const ac = new AbortController();
    const sig = { signal: ac.signal };
    const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
    const f = (n: number | string) =>
      String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const esc = (s: unknown) =>
      String(s).replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          }[c] || c)
      );

    const CATS = EVENT_CATEGORIES;

    interface Tier {
      id?: string;
      n: string;
      p: number;
      l: number;
      capacity?: number;
      sold?: number;
    }
    interface PulseEvent {
      id: string;
      slug?: string;
      title: string;
      cat: string;
      date: string;
      startsAt: string;
      venue: string;
      county?: string;
      hue: number;
      promo: number;
      recentBookingsCount?: number;
      posterUrl?: string | null;
      featuredOverride?: boolean;
      desc: string;
      tiers: Tier[];
    }

    let cat = "All";
    let county = "All Counties";
    let dateWindow: DateWindow = "all";
    let searchQuery = "";
    let sortMode: "featured" | "selling_fast" | "soonest" | "lowest_price" = "featured";
    const affiliateCode =
      new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() ||
      "";
    let events: PulseEvent[] =
      dataSource === "supabase"
        ? initialEvents ?? []
        : initialEvents && initialEvents.length > 0
        ? initialEvents
        : filterEndedEvents(FALLBACK_SEED_EVENTS);

    function syncEvents() {
      fetch("/api/events")
        .then((res) => res.json())
        .then((data) => {
          if (data?.success && Array.isArray(data.events)) {
            events = data.events;
            render();
          }
        })
        .catch(() => {});
    }

    let tt: ReturnType<typeof setTimeout>;
    function toast(m: string) {
      const e = $("#toast");
      if (!e) return;
      e.textContent = m;
      e.classList.add("show");
      clearTimeout(tt);
      tt = setTimeout(() => {
        e.classList.remove("show");
      }, 3800);
    }
    toastRef.current = toast;

    const min = (e: PulseEvent) =>
      e.tiers.length > 0 ? Math.min(...e.tiers.map((t) => t.p)) : 0;
    const byId = (id: string) =>
      events.find((e) => e.id === id || e.slug === id);

    /* ── Featured Marquee + Event list render ── */
    function render() {
      const cs = ["All", ...Object.keys(CATS)];
      const catsEl = $("#cats");
      if (catsEl) {
        catsEl.innerHTML = cs
          .map(
            (c) =>
              `<button class="chip${
                c === cat ? " on" : ""
              }" data-c="${c}" aria-pressed="${c === cat}">${c}</button>`
          )
          .join("");
      }

      // Featured Events Marquee (promoted first, padded so marquee stays rich)
      const featTrackEl = $("#feat-marquee-track");
      if (featTrackEl) {
        const overrideTop = cms.hero.takeoverEventId
          ? byId(cms.hero.takeoverEventId)
          : undefined;
        const sortedFeatured = [...events].sort((a, b) => b.promo - a.promo);
        const ordered = overrideTop
          ? [overrideTop, ...sortedFeatured.filter((x) => x.id !== overrideTop.id)]
          : sortedFeatured;
        const pool = ordered.slice(0, 8);
        const looped = pool.length > 0 ? [...pool, ...pool] : [];
        featTrackEl.innerHTML = looped
          .map((e, idx) => {
            const safePoster = sanitizeUrl(e.posterUrl);
            const isHeroImg = idx < 4;
            const badgeText =
              e.promo >= 2 ? "Featured" : e.promo === 1 ? "Boosted" : "Upcoming";
            return `<a class="feat-marquee-card" href="/events/${esc(e.slug || e.id)}">
              <div class="kenya-ribbon"></div>
              <div class="feat-marquee-media kenya-flag-cover ${
                safePoster ? "feat-marquee-media--poster" : "feat-marquee-media--flag"
              }">
                ${
                  safePoster
                    ? `<img src="${esc(
                        safePoster
                      )}" alt="${esc(
                        e.title
                      )}" width="296" height="176" loading="eager" decoding="async"${
                        isHeroImg ? ' fetchpriority="high"' : ""
                      } class="feat-marquee-poster-img" />`
                    : ""
                }
                <div style="${
                  safePoster
                    ? "position:absolute;top:10px;left:10px;right:10px;z-index:4;"
                    : "position:relative;z-index:4;"
                }display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(11,13,12,0.68);color:#ffffff">${esc(
                    e.cat
                  )}</span>
                  <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:#ffffff;color:#0b0d0c">${badgeText}</span>
                </div>
                ${
                  safePoster
                    ? ""
                    : `<div style="position:relative;z-index:3;font-family:'JetBrains Mono',monospace;font-weight:800;font-size:15px;line-height:1.2">${esc(
                        e.title
                      )}</div>`
                }
              </div>
              <div style="padding:12px 14px;display:grid;gap:4px;font-size:12px;color:var(--mute)">
                ${
                  safePoster
                    ? `<div style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:14px;line-height:1.25;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(
                        e.title
                      )}</div>`
                    : ""
                }
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:165px">${esc(
                    e.venue
                  )}</span>
                  <b style="color:var(--ink);white-space:nowrap">KES ${f(min(e))}</b>
                </div>
              </div>
            </a>`;
          })
          .join("");
      }

      const list = events
        .filter((e) => {
          const matchCat =
            cat === "All" || e.cat.toLowerCase() === cat.toLowerCase();
          const matchCounty =
            county === "All Counties" ||
            (e.county || "").toLowerCase().includes(county.toLowerCase()) ||
            e.venue.toLowerCase().includes(county.toLowerCase());
          const matchDate = matchesDateWindow(e.startsAt, dateWindow);
          const q = searchQuery.trim().toLowerCase();
          const matchSearch =
            !q ||
            e.title.toLowerCase().includes(q) ||
            e.venue.toLowerCase().includes(q) ||
            (e.desc || "").toLowerCase().includes(q);
          return matchCat && matchCounty && matchDate && matchSearch;
        })
        .sort((a, b) => {
          if (sortMode === "lowest_price") return min(a) - min(b);
          if (sortMode === "soonest") {
            return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
          }
          if (sortMode === "selling_fast") {
            return (
              ((b.recentBookingsCount || 0) + b.promo * 10) -
              ((a.recentBookingsCount || 0) + a.promo * 10)
            );
          }
          return b.promo - a.promo;
        });

      const gridEl = $("#grid");
      const homeEventsCta = $("#home-events-cta");
      const homeList = list.slice(0, 5);
      if (gridEl) {
        gridEl.innerHTML = homeList.length
          ? homeList
              .map((e, idx) => {
                const safePoster = sanitizeUrl(e.posterUrl);
                const totalRem = e.tiers.reduce((s, t) => s + Math.max(0, t.l || 0), 0);
                const totalCap = e.tiers.reduce((s, t) => s + Math.max(0, t.capacity || 0), 0);
                const soldPct =
                  totalCap > 0
                    ? Math.round(((totalCap - totalRem) / totalCap) * 100)
                    : 0;
                const scarcityBadge =
                  totalRem <= 0
                    ? '<span class="badge" style="background:#c8102e;color:#fff;right:auto;left:12px">Waitlist</span>'
                    : totalRem <= 15
                    ? `<span class="badge" style="background:#c8102e;color:#fff;right:auto;left:12px">Only ${totalRem} left</span>`
                    : soldPct >= 65
                    ? '<span class="badge" style="background:#c8102e;color:#fff;right:auto;left:12px">Selling Fast</span>'
                    : "";
                return `<article class="ev" data-id="${esc(
                  e.id
                )}"><div class="kenya-ribbon"></div><div class="art ${
                  safePoster ? "art-has-poster" : "kenya-flag-cover"
                }">${
                  safePoster
                    ? `<img src="${esc(
                        safePoster
                      )}" alt="${esc(
                        e.title
                      )}" loading="eager" decoding="async"${
                        idx < 3 ? ' fetchpriority="high"' : ""
                      } class="art-poster" />`
                    : `<span class="art-title">${esc(e.title)}</span>`
                }${scarcityBadge}${
                  e.promo > 1
                    ? '<span class="badge">Featured</span>'
                    : e.promo
                    ? '<span class="badge">Boosted</span>'
                    : ""
                }</div><div class="bd">${
                  safePoster ? `<b class="ev-card-title">${esc(e.title)}</b>` : ""
                }<b>${esc(e.cat)}</b><span>${esc(
                  e.date
                )}</span><span>${esc(e.venue)}</span><span>${
                  min(e) > 0 ? `From KES ${f(min(e))}` : "Free Entry"
                }</span><div class="more"><span>${esc(
                  (e.desc || "").slice(0, 160)
                )}</span><span>${e.tiers
                  .map((t) => `${esc(t.n)} KES ${f(t.p)}`)
                  .join(
                    ", "
                  )}</span></div><div class="row"><button class="btn ghost" data-m="1" aria-expanded="false">Details</button><a class="btn" href="/events/${esc(
                  e.slug || e.id
                )}">${totalRem <= 0 ? "Join Waitlist" : "Get Tickets"}</a></div></div></article>`;
              })
              .join("")
          : events.length === 0
          ? '<p class="lead">No upcoming events published yet. Check back soon or list your event.</p>'
          : '<p class="lead">Nothing under this filter right now. Try another search, county, or date.</p>';
      }
      if (homeEventsCta) {
        const ctaLink = homeEventsCta.querySelector("a");
        if (ctaLink) {
          ctaLink.textContent = "View More";
        }
        (homeEventsCta as HTMLElement).style.display =
          list.length > 0 ? "flex" : "none";
      }
    }

    const catsEl = $("#cats");
    catsEl?.addEventListener(
      "click",
      (e) => {
        const b = (e.target as HTMLElement).closest("[data-c]") as HTMLElement | null;
        if (b && b.dataset.c) {
          cat = b.dataset.c;
          render();
        }
      },
      sig
    );

    const countySel = $("#county-sel") as HTMLSelectElement | null;
    if (countySel) {
      countySel.innerHTML = KENYAN_COUNTIES.map(
        (c) => `<option value="${esc(c)}">${esc(c)}</option>`
      ).join("");
      countySel.addEventListener(
        "change",
        () => {
          county = countySel.value || "All Counties";
          render();
        },
        sig
      );
    }

    const whenSel = $("#when-sel") as HTMLSelectElement | null;
    whenSel?.addEventListener(
      "change",
      () => {
        dateWindow = (whenSel.value as DateWindow) || "all";
        render();
      },
      sig
    );

    const searchEl = $("#home-search") as HTMLInputElement | null;
    searchEl?.addEventListener(
      "input",
      () => {
        searchQuery = searchEl.value || "";
        render();
      },
      sig
    );

    const sortSel = $("#sort-sel") as HTMLSelectElement | null;
    sortSel?.addEventListener(
      "change",
      () => {
        sortMode =
          (sortSel.value as "featured" | "selling_fast" | "soonest" | "lowest_price") ||
          "featured";
        render();
      },
      sig
    );

    const gridEl = $("#grid");
    gridEl?.addEventListener(
      "click",
      (e) => {
        const a = (e.target as HTMLElement).closest(".ev") as HTMLElement | null;
        if (!a) return;
        const m = (e.target as HTMLElement).closest("[data-m]") as HTMLElement | null;
        if (m) {
          e.preventDefault();
          const op = a.classList.toggle("open");
          m.textContent = op ? "Show less" : "Details";
          m.setAttribute("aria-expanded", String(op));
        }
      },
      sig
    );

    /* ── Real-Time M-Pesa Daraja & Supabase Checkout Flow ── */
    interface PayConfig {
      mode: "ticket" | "promotion";
      label: string;
      unitAmount: number;
      maxQty?: number;
      eventId?: string;
      tierId?: string;
      tierName?: string;
      packageId?: string;
      onSuccess: (receipt?: string, tickets?: { code: string; accessToken?: string }[]) => void;
    }

    let activePay: PayConfig | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    function cleanupCheckout() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function resetModalView(config: PayConfig) {
      cleanupCheckout();
      const mpBox = $("#mp-box");
      if (!mpBox) return;

      let savedPhone = "";
      try {
        savedPhone = localStorage.getItem("pulse_phone") || "";
      } catch {
        // ignore
      }

      const isTicket = config.mode === "ticket";
      const maxQ = config.maxQty || 10;
      let appliedDiscount = 0;
      let appliedPromo = "";

      mpBox.innerHTML = `
        <div class="kenya-ribbon" style="border-radius:4px;margin-bottom:4px"></div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
          <div>
            <div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="display:inline-flex;align-items:center;justify-content:center;background:#ffffff;border:1px solid rgba(11,13,12,0.12);border-radius:8px;padding:3px 7px;height:26px">
                <img src="/brands/mpesa.svg" alt="M-Pesa" style="height:18px;width:auto;display:block" />
              </span>
            </div>
            <h3 id="mt" style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:19px;margin:0;line-height:1.2">${esc(
              config.label
            )}</h3>
          </div>
          <button class="btn ghost" id="x" style="padding:4px 10px;min-height:32px;border-radius:50%;font-size:16px">×</button>
        </div>
        ${
          isTicket
            ? `<label style="display:grid;gap:6px;font-size:13px;color:var(--mute);margin-top:4px">
                Quantity
                <select id="qty" style="width:100%">
                  ${Array.from({ length: maxQ })
                    .map(
                      (_, i) =>
                        `<option value="${i + 1}">${i + 1} ${
                          i === 0 ? "pass" : "passes"
                        } (KES ${f(config.unitAmount * (i + 1))})</option>`
                    )
                    .join("")}
                </select>
              </label>
              <div style="display:grid;gap:6px;font-size:13px;color:var(--mute)">
                Promo Code (optional)
                <div style="display:flex;gap:8px">
                  <input id="pcode" type="text" placeholder="Promo Code (optional)" style="flex:1;text-transform:uppercase;font-family:monospace" />
                  <button class="btn ghost" id="papply" type="button" style="min-height:40px;padding:6px 14px;font-size:12px">Apply</button>
                </div>
                <span id="pmsg" style="font-size:12px;color:var(--b)"></span>
              </div>`
            : ""
        }
        <label style="display:grid;gap:6px;font-size:13px;color:var(--mute);margin-top:4px">
          Phone
          <input id="ph" type="tel" required inputmode="tel" autocomplete="tel" placeholder="Phone" value="${esc(
            savedPhone
          )}" style="width:100%" />
        </label>
        ${
          isTicket
            ? `<label style="display:grid;gap:6px;font-size:13px;color:var(--mute)">
                Email Address (optional)
                <input id="em" type="email" autocomplete="email" placeholder="Email Address (optional)" style="width:100%" />
              </label>`
            : ""
        }
        <div id="me" style="color:var(--a);font-size:13px;min-height:18px;line-height:1.4"></div>
        <button class="btn" id="go" style="width:100%;font-weight:700">Complete Order: KES ${f(
          config.unitAmount
        )}</button>
      `;

      $("#x")?.addEventListener("click", () => {
        const mp = $("#mp");
        if (mp) mp.hidden = true;
        cleanupCheckout();
      });

      const qtySel = $("#qty") as HTMLSelectElement | null;
      const goBtn = $("#go") as HTMLButtonElement | null;
      const refreshBtnAmt = () => {
        const q = Number(qtySel?.value || 1);
        const total = Math.max(0, config.unitAmount * q - appliedDiscount);
        if (goBtn) goBtn.textContent = `Complete Order: KES ${f(total)}`;
      };

      qtySel?.addEventListener("change", () => {
        appliedDiscount = 0;
        appliedPromo = "";
        const pm = $("#pmsg");
        if (pm) pm.textContent = "";
        refreshBtnAmt();
      });

      $("#papply")?.addEventListener("click", async () => {
        const pInput = $("#pcode") as HTMLInputElement | null;
        const pm = $("#pmsg");
        const code = (pInput?.value || "").trim().toUpperCase();
        if (!code || !pm) return;
        pm.textContent = "Checking code…";
        try {
          const res = await fetch("/api/promos/validate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code,
              eventId: config.eventId,
              tierId: config.tierId,
              quantity: Number(qtySel?.value || 1),
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.valid) {
            appliedDiscount = 0;
            appliedPromo = "";
            pm.style.color = "var(--a)";
            pm.textContent = data.error || "Invalid promo code.";
          } else {
            appliedDiscount = data.discountKes || 0;
            appliedPromo = data.code || code;
            pm.style.color = "var(--b)";
            pm.textContent = `Applied ${appliedPromo} (-KES ${f(appliedDiscount)})`;
          }
          refreshBtnAmt();
        } catch {
          pm.textContent = "Could not validate code right now.";
        }
      });

      const ph = $("#ph") as HTMLInputElement | null;
      if (ph) {
        ph.focus();
        ph.addEventListener("keydown", (e) => {
          if (e.key === "Enter") $("#go")?.click();
        });
      }

      $("#go")?.addEventListener("click", async () => {
        const phoneInput = $("#ph") as HTMLInputElement | null;
        const emailInput = $("#em") as HTMLInputElement | null;
        const me = $("#me");
        const qty = Number(qtySel?.value || 1);
        const totalAmt = Math.max(0, config.unitAmount * qty - appliedDiscount);

        const phoneCheck = validatePhone(phoneInput?.value || "", { required: true });
        if (!phoneCheck.valid || !phoneCheck.normalized) {
          if (me) me.textContent = phoneCheck.error || "Enter a valid Kenyan mobile number.";
          return;
        }
        const emailCheck = validateEmail(emailInput?.value || "", { required: false });
        if (!emailCheck.valid) {
          if (me) me.textContent = emailCheck.error || "Enter a valid email address.";
          return;
        }
        const v = phoneCheck.normalized;

        if (me) me.textContent = "";
        try {
          localStorage.setItem("pulse_phone", v);
        } catch {
          // ignore
        }
        if (goBtn) {
          goBtn.disabled = true;
          goBtn.textContent = "Processing, please check your phone to authorize…";
        }

        try {
          const endpoint = isTicket ? "/api/checkout" : "/api/promotions/checkout";
          const buyerEmailVal = emailCheck.normalized || undefined;
          const idemKey = `home-${config.eventId || "ev"}-${config.tierId || "pr"}-${qty}-${Date.now()}`;
          const payload = isTicket
            ? {
                phone: v,
                amount: totalAmt,
                eventId: config.eventId,
                tierId: config.tierId,
                tierName: config.tierName,
                quantity: qty,
                buyerEmail: buyerEmailVal,
                promoCode: appliedPromo || undefined,
                affiliateCode: affiliateCode || undefined,
                accountRef: "TICKETPROM",
                idempotencyKey: idemKey,
              }
            : {
                phone: v,
                eventId: config.eventId,
                packageId: config.packageId,
              };

          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idemKey,
            },
            body: JSON.stringify(payload),
          });

          const data = await res.json();
          if (!res.ok || !data.success) {
            throw new Error(data.error || "Could not send M-Pesa prompt.");
          }

          if (data.status === "paid") {
            renderPaidSuccess(data, config);
          } else {
            renderAwaitingPin(
              data.checkoutRequestId,
              data.phone || v,
              data.amount ?? totalAmt,
              config,
              data.expiresAt
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          renderPaymentFailed(v, totalAmt, config, "", msg);
        }
      });
    }

    function renderPaymentFailed(
      phone: string,
      totalAmt: number,
      config: PayConfig,
      checkoutRequestId: string,
      errorReason?: string
    ) {
      cleanupCheckout();
      const mpBox = $("#mp-box");
      if (!mpBox) return;

      const reasonText =
        errorReason ||
        "We apologize, we were unable to process your payment. Try again.";

      mpBox.innerHTML = `
        <div class="kenya-ribbon" style="border-radius:4px;margin-bottom:4px"></div>
        <div style="text-align:center;display:grid;gap:12px">
          <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:19px;margin:0">Payment Unable to Complete</h3>
          <p style="color:var(--a);font-size:13px;margin:0;line-height:1.5;font-weight:600">
            ${esc(reasonText)}
          </p>
          <label style="display:grid;gap:6px;font-size:12px;color:var(--mute);text-align:left">
            Confirm M-Pesa Phone Number
            <input id="mp-retry-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Phone" value="${esc(
              phone
            )}" style="width:100%" />
          </label>
          <div id="mp-retry-err" style="color:var(--a);font-size:12px;min-height:16px"></div>
          <button class="btn" id="mp-retry" style="width:100%">Retry Again: KES ${f(totalAmt)}</button>
          ${
            checkoutRequestId
              ? `<button class="btn ghost" id="mp-verify-fail" style="width:100%;font-size:12px">Verify M-Pesa Status</button>`
              : ""
          }
          <button class="btn ghost" id="mp-close-fail" style="width:100%">Close</button>
        </div>
      `;

      $("#mp-retry")?.addEventListener("click", () => {
        const retryPhone = ($("#mp-retry-phone") as HTMLInputElement | null)?.value?.trim() || "";
        try {
          if (retryPhone) localStorage.setItem("pulse_phone", retryPhone);
        } catch {
          // ignore
        }
        resetModalView(config);
      });

      $("#mp-verify-fail")?.addEventListener("click", async () => {
        if (!checkoutRequestId) return;
        const r = await fetch("/api/orders/verify-mpesa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkoutRequestId }),
        });
        const d = await r.json();
        if (d.status === "paid") renderPaidSuccess(d, config);
        else toast(d.message || "Payment not confirmed yet.");
      });

      $("#mp-close-fail")?.addEventListener("click", () => {
        const mp = $("#mp");
        if (mp) mp.hidden = true;
      });
    }

    function renderAwaitingPin(
      checkoutRequestId: string,
      phone: string,
      totalAmt: number,
      config: PayConfig,
      expiresAtIso?: string
    ) {
      const mpBox = $("#mp-box");
      if (!mpBox) return;

      toast(`Processing, please check your phone (${phone}) to authorize.`);

      mpBox.innerHTML = `
        <div style="text-align:center;display:grid;gap:14px;padding:8px 0">
          <div style="display:flex;justify-content:center;margin:6px 0">
            <div class="mpesa-pulse-ring"></div>
          </div>
          <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:19px;margin:0">Processing, please check your phone to authorize</h3>
          <p style="color:var(--mute);font-size:13px;margin:0;line-height:1.5">
            Authorize the M-Pesa prompt on <b style="color:var(--ink)">${esc(phone)}</b> for <b style="color:var(--b)">KES ${f(totalAmt)}</b>.
          </p>
          <button class="btn ghost" id="mp-verify" style="display:none;width:100%;font-size:12px">Already paid? Verify M-Pesa Status</button>
          <button class="btn ghost" id="mp-cancel" style="width:100%;margin-top:2px">Cancel</button>
        </div>
      `;

      $("#mp-cancel")?.addEventListener("click", () => {
        cleanupCheckout();
        const mp = $("#mp");
        if (mp) mp.hidden = true;
        toast("Checkout cancelled.");
      });

      const verifyBtn = $("#mp-verify") as HTMLButtonElement | null;
      verifyBtn?.addEventListener("click", async () => {
        verifyBtn.disabled = true;
        verifyBtn.textContent = "Checking Safaricom…";
        try {
          const vRes = await fetch("/api/orders/verify-mpesa", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkoutRequestId }),
          });
          const vData = await vRes.json();
          if (vData.status === "paid") {
            cleanupCheckout();
            renderPaidSuccess(vData, config);
          } else if (vData.status === "failed") {
            renderPaymentFailed(phone, totalAmt, config, checkoutRequestId, vData.message);
          } else {
            verifyBtn.disabled = false;
            verifyBtn.textContent = "Still pending. Tap to re-check";
          }
        } catch {
          verifyBtn.disabled = false;
          verifyBtn.textContent = "Verify M-Pesa Status";
        }
      });

      const startedAtMs = Date.now();
      const parsedExpiry = expiresAtIso ? new Date(expiresAtIso).getTime() : NaN;
      const deadlineMs =
        !isNaN(parsedExpiry) && parsedExpiry > startedAtMs
          ? parsedExpiry
          : startedAtMs + 5 * 60 * 1000;
      let lastVerifyAtMs = 0;

      pollTimer = setInterval(async () => {
        const now = Date.now();
        const elapsedMs = now - startedAtMs;
        if (elapsedMs >= 18_000 && verifyBtn) {
          verifyBtn.style.display = "inline-flex";
        }
        if (now >= deadlineMs) {
          renderPaymentFailed(
            phone,
            totalAmt,
            config,
            checkoutRequestId,
            "M-Pesa payment timed out after 5 minutes. If money was deducted, tap Verify M-Pesa Status below, or retry again."
          );
          return;
        }
        try {
          const sRes = await fetch(
            `/api/orders/status?checkoutRequestId=${encodeURIComponent(
              checkoutRequestId
            )}`
          );
          if (!sRes.ok) return;
          const sData = await sRes.json();
          if (sData.status === "paid") {
            cleanupCheckout();
            renderPaidSuccess(sData, config);
          } else if (sData.status === "failed" || sData.status === "expired") {
            renderPaymentFailed(
              phone,
              totalAmt,
              config,
              checkoutRequestId,
              sData.failureReason ||
                (sData.status === "expired"
                  ? "M-Pesa payment window timed out after 5 minutes. Please retry again."
                  : undefined)
            );
          } else if (elapsedMs >= 20_000 && now - lastVerifyAtMs >= 12_000) {
            lastVerifyAtMs = now;
            const vRes = await fetch("/api/orders/verify-mpesa", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ checkoutRequestId }),
            });
            if (vRes.ok) {
              const vData = await vRes.json();
              if (vData.status === "paid") {
                cleanupCheckout();
                renderPaidSuccess(vData, config);
              } else if (vData.status === "failed") {
                renderPaymentFailed(
                  phone,
                  totalAmt,
                  config,
                  checkoutRequestId,
                  vData.message
                );
              }
            }
          }
        } catch {
          // ignore
        }
      }, 1500);
    }

    interface OrderStatusResponse {
      mpesaReceipt?: string;
      orderUrl?: string;
      phone?: string;
      tickets?: { code: string; accessToken?: string }[];
    }

    function renderPaidSuccess(orderData: OrderStatusResponse, config: PayConfig) {
      const mpBox = $("#mp-box");
      if (!mpBox) return;

      const receipt = orderData.mpesaReceipt || "CONFIRMED";
      const issuedTickets = orderData.tickets || [];
      const orderHubHtml = orderData.orderUrl
        ? `<a href="${esc(orderData.orderUrl)}" class="btn ghost" style="width:100%;font-size:12px">View Full Order &amp; PDF Downloads →</a>`
        : "";
      const ticketsHtml =
        issuedTickets.length > 0
          ? issuedTickets
              .map((tk) => {
                const tkPath = `/tickets/${esc(tk.code)}${
                  tk.accessToken ? `?t=${encodeURIComponent(tk.accessToken)}` : ""
                }`;
                return `<div style="background:var(--surface);border:1px dashed var(--b);border-radius:14px;padding:12px;text-align:left">
                  <div style="font-size:10px;text-transform:uppercase;color:var(--b);font-weight:700;letter-spacing:0.05em">Valid Gate Pass</div>
                  <div style="font-size:16px;font-weight:800;font-family:monospace;color:var(--ink);margin:4px 0">${esc(
                    tk.code
                  )}</div>
                  <a href="${tkPath}" class="btn" style="width:100%;margin-top:6px;font-size:13px">Open QR Gate Pass</a>
                </div>`;
              })
              .join("")
          : `<p style="color:var(--mute);font-size:12px;margin:0">Your campaign is now active on TicketProm.</p>`;

      mpBox.innerHTML = `
        <div class="kenya-ribbon" style="border-radius:4px;margin-bottom:4px"></div>
        <div style="text-align:center;display:grid;gap:12px;padding:4px 0;max-height:78vh;overflow-y:auto">
          <div style="width:48px;height:48px;border-radius:50%;background:rgba(0,107,63,0.14);border:2px solid var(--b);display:flex;align-items:center;justify-content:center;margin:0 auto;color:var(--b);font-size:24px;font-weight:800">
            ✓
          </div>
          <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:20px;margin:0">Pass Confirmed</h3>
          <p style="color:var(--mute);font-size:13px;margin:0">
            M-Pesa Receipt: <b style="color:var(--ink);font-family:monospace">${esc(receipt)}</b>
          </p>
          ${ticketsHtml}
          ${orderHubHtml}
          <button class="btn ghost" id="mp-done" style="width:100%;font-weight:700">Done</button>
        </div>
      `;

      $("#mp-done")?.addEventListener("click", () => {
        const mp = $("#mp");
        if (mp) mp.hidden = true;
        config.onSuccess(receipt, orderData.tickets);
      });
    }

    function pay(config: PayConfig) {
      activePay = config;
      const mp = $("#mp");
      if (mp) mp.hidden = false;
      resetModalView(activePay);
    }

    /* ── Promotion packages from CMS ── */
    const activePackages = cms.promo_packages.filter((p) => p.active);
    const pkEl = $("#pk");
    if (pkEl) {
      const offerMeta: Record<string, { badge: string; roi: string; cta: string; featured?: boolean }> = {
        boost: {
          badge: "Fast Launch",
          roi: "Ideal for early-bird momentum: pinned #1 in your category.",
          cta: "Activate Boost",
        },
        spotlight: {
          badge: "Most Popular",
          roi: "Best sell-out value: marquee homepage placement + reel push.",
          cta: "Claim Spotlight",
          featured: true,
        },
        takeover: {
          badge: "Maximum Reach",
          roi: "Full festival dominance: 3D homepage hero takeover + concierge.",
          cta: "Book Takeover",
        },
      };
      pkEl.innerHTML = activePackages
        .map((k, i) => {
          const meta = offerMeta[k.id] || {
            badge: `Tier ${k.level || i + 1}`,
            roi: `Featured promotion across TicketProm for ${k.duration_days} days.`,
            cta: `Activate ${k.name}`,
          };
          const days = Math.max(1, Number(k.duration_days || 7));
          const perDay = Math.round(k.price_kes / days);
          return `<div class="panel${meta.featured ? " pk-featured" : ""}">
            <div class="kenya-ribbon" style="border-radius:4px"></div>
            <div class="pk-top">
              <span class="pk-badge">${esc(meta.badge)}</span>
              <span class="pk-duration">${days} Days Live</span>
            </div>
            <h3>${esc(k.name)}</h3>
            <div class="price">
              <small style="font:600 15px DM Sans,sans-serif">KES</small> ${f(k.price_kes)}
              <span class="pk-perday">KES ${f(perDay)}/day</span>
            </div>
            <div class="pk-roi">${esc(meta.roi)}</div>
            <ul>${k.features.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            <button class="btn" data-k="${i}" style="width:100%;margin-top:6px">${esc(meta.cta)}</button>
          </div>`;
        })
        .join("");
    }

    pkEl?.addEventListener(
      "click",
      (ev) => {
        const b = (ev.target as HTMLElement).closest("[data-k]") as HTMLElement | null;
        if (!b || !b.dataset.k) return;
        const k = activePackages[+b.dataset.k];
        if (!k) return;

        if (!isOrganizerReadyRef.current) {
          window.location.href = `/login?tab=register&next=${encodeURIComponent(
            "/dashboard?tab=events"
          )}`;
          return;
        }

        const psel = $("#psel") as HTMLSelectElement | null;
        const selectedId = psel?.value || "";
        const orgEvent = organizerEventsRef.current.find((item) => item.id === selectedId);
        if (!orgEvent) {
          toast("Add an event in your Organizer Hub before promoting.");
          return;
        }

        pay({
          mode: "promotion",
          label: `${k.name} for ${orgEvent.title}`,
          unitAmount: k.price_kes,
          eventId: orgEvent.id,
          packageId: k.id,
          onSuccess: (receipt) => {
            toast(`${orgEvent.title} is now boosted! Receipt: ${receipt || "PAID"}`);
            syncEvents();
          },
        });
      },
      sig
    );

    render();
    if (!initialEvents || initialEvents.length === 0) {
      syncEvents();
    }

    /* ── 3D Kenyan Flag Tunnel & Floating Droplets in Three.js (lazy & mobile-first) ── */
    const cv = $("#gl") as HTMLCanvasElement | null;
    let R: THREE.WebGLRenderer | null = null;
    let animId = 0;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let themeObserver: MutationObserver | null = null;
    let resizeObs: ResizeObserver | null = null;

    const initThreeScene = async () => {
      if (!cv || ac.signal.aborted) return;
      const THREE = await import("three");
      if (ac.signal.aborted) return;

      const isMobile = window.matchMedia("(max-width: 767px)").matches;
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const dpr = window.devicePixelRatio || 1;
      try {
        R = new THREE.WebGLRenderer({
          canvas: cv,
          antialias: true,
          alpha: true,
          powerPreference: isMobile ? "low-power" : "high-performance",
        });
      } catch (error) {
        rootRef.current?.classList.add("gl-fallback");
        console.warn("WebGL tunnel unavailable; showing the CSS fallback.", error);
      }

      if (R) {
        R.setPixelRatio(Math.min(dpr, 1.5));
        const S = new THREE.Scene();

        S.add(new THREE.AmbientLight(0xffffff, 0.95));
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
        keyLight.position.set(12, 18, 24);
        S.add(keyLight);

        const isDark = () =>
          document.documentElement.getAttribute("data-theme") === "dark";

        const applySceneTheme = () => {
          const dark = isDark();
          const bgHex = dark ? 0x090b0a : 0xffffff;
          S.background = new THREE.Color(bgHex);
          S.fog = new THREE.FogExp2(bgHex, dark ? 0.0025 : 0.0012);
        };
        applySceneTheme();

        const LEN = 420;
        const N = isMobile ? 22 : 42;
        const rings: THREE.Mesh[] = [];
        const beams: THREE.Mesh[] = [];
        const initialAspect = window.innerWidth / window.innerHeight;
        const ringScale = isMobile
          ? Math.min(0.8, Math.max(0.55, initialAspect * 2.2))
          : 1;
        const getCameraFov = () => {
          const aspect = window.innerWidth / window.innerHeight;
          if (aspect < 0.8) {
            const outerRingRadius = 10.7 * ringScale;
            const ringSpacing = LEN / N;
            const fitFov =
              (2 *
                Math.atan(outerRingRadius / (ringSpacing * Math.max(aspect, 0.25))) *
                180) /
                Math.PI +
              6;
            return Math.min(118, Math.max(isMobile ? 90 : 70, fitFov));
          }
          return isMobile ? 85 : 70;
        };
        const C = new THREE.PerspectiveCamera(getCameraFov(), 1, 0.1, 600);

        const lightPalette = [0x0b0d0c, 0xc8102e, 0x006b3f];
        const darkPalette = [0xc8102e, 0xf8f6f0, 0x16a34a];
        const getPalette = () => (isDark() ? darkPalette : lightPalette);

        const pal = getPalette();
        const torusRadialSegs = isMobile ? 10 : 8;
        const torusTubularSegs = isMobile ? 48 : 52;
        for (let i = 0; i < N; i++) {
          const r = new THREE.Mesh(
            new THREE.TorusGeometry(
              9 + Math.sin(i * 0.7) * 1.5,
              isMobile ? 0.2 : 0.115,
              torusRadialSegs,
              torusTubularSegs
            ),
            new THREE.MeshBasicMaterial({
              color: pal[i % pal.length],
              transparent: true,
              opacity: isDark() ? 0.85 : 0.95,
            })
          );
          r.position.z = -i * (LEN / N);
          r.userData.i = i;
          S.add(r);
          rings.push(r);
        }

        // Soft circular droplet sprite texture for point particles
        const dropCanvas = document.createElement("canvas");
        dropCanvas.width = 64;
        dropCanvas.height = 64;
        const dctx = dropCanvas.getContext("2d");
        if (dctx) {
          const grad = dctx.createRadialGradient(24, 22, 2, 32, 32, 28);
          grad.addColorStop(0, "rgba(255,255,255,1)");
          grad.addColorStop(0.55, "rgba(255,255,255,0.92)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
          dctx.fillStyle = grad;
          dctx.beginPath();
          dctx.arc(32, 32, 28, 0, Math.PI * 2);
          dctx.fill();
        }
        const dropTex = new THREE.CanvasTexture(dropCanvas);

        const pc = isMobile ? 420 : 680;
        const pp = new Float32Array(pc * 3);
        const pColors = new Float32Array(pc * 3);
        const tmpC = new THREE.Color();
        const refreshParticleColors = () => {
          const curPal = getPalette();
          for (let j = 0; j < pc; j++) {
            tmpC.setHex(curPal[j % curPal.length]);
            pColors[j * 3] = tmpC.r;
            pColors[j * 3 + 1] = tmpC.g;
            pColors[j * 3 + 2] = tmpC.b;
          }
          pg.attributes.color.needsUpdate = true;
        };

        for (let j = 0; j < pc; j++) {
          const a = Math.random() * 6.283;
          const rd = 3 + Math.random() * 17;
          pp[j * 3] = Math.cos(a) * rd;
          pp[j * 3 + 1] = Math.sin(a) * rd;
          pp[j * 3 + 2] = -Math.random() * LEN;
        }
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.BufferAttribute(pp, 3));
        pg.setAttribute("color", new THREE.BufferAttribute(pColors, 3));
        refreshParticleColors();

        const pm = new THREE.PointsMaterial({
          size: isDark() ? (isMobile ? 0.32 : 0.24) : (isMobile ? 0.48 : 0.38),
          map: dropTex,
          alphaTest: 0.04,
          transparent: true,
          opacity: isDark() ? 0.8 : 0.92,
          vertexColors: true,
          depthWrite: false,
        });
        S.add(new THREE.Points(pg, pm));

        // 3D liquid droplet meshes suspended around the tunnel
        const dropPts: THREE.Vector2[] = [];
        for (let s = 0; s <= 12; s++) {
          const t = s / 12;
          const rad = Math.sin(t * Math.PI) * (1 - t * 0.42) * 0.44;
          const yy = (0.5 - t) * 1.25;
          dropPts.push(new THREE.Vector2(Math.max(0.001, rad), yy));
        }
        const dropletGeo = new THREE.LatheGeometry(dropPts, isMobile ? 10 : 16);
        const droplets: {
          mesh: THREE.Mesh;
          baseY: number;
          phase: number;
          speed: number;
        }[] = [];

        const dropletCount = isMobile ? 16 : 24;
        for (let dIdx = 0; dIdx < dropletCount; dIdx++) {
          const angle = Math.random() * Math.PI * 2;
          const rad = 6.2 + Math.random() * 11.5;
          const dMat = new THREE.MeshPhongMaterial({
            color: pal[dIdx % pal.length],
            specular: 0xffffff,
            shininess: 95,
            transparent: true,
            opacity: isDark() ? 0.82 : 0.9,
          });
          const drop = new THREE.Mesh(dropletGeo, dMat);
          const sc = 0.65 + Math.random() * 1.15;
          drop.scale.setScalar(sc);
          const bx = Math.cos(angle) * rad;
          const by = Math.sin(angle) * rad;
          const bz = -10 - Math.random() * (LEN - 20);
          drop.position.set(bx, by, bz);
          S.add(drop);
          droplets.push({
            mesh: drop,
            baseY: by,
            phase: Math.random() * Math.PI * 2,
            speed: 0.6 + Math.random() * 0.9,
          });
        }

        const beamCount = isMobile ? 5 : 7;
        for (let k = 0; k < beamCount; k++) {
          const b = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 2.8, 60, 12, 1, true),
            new THREE.MeshBasicMaterial({
              color: pal[k % pal.length],
              transparent: true,
              opacity: isDark() ? 0.14 : 0.18,
              depthWrite: false,
              side: THREE.DoubleSide,
            })
          );
          b.position.set((k - (beamCount - 1) / 2) * 4, -6, -LEN - 10);
          S.add(b);
          beams.push(b);
        }

        themeObserver = new MutationObserver(() => {
          applySceneTheme();
          const dark = isDark();
          const curPal = getPalette();
          rings.forEach((r, idx) => {
            const m = r.material as THREE.MeshBasicMaterial;
            m.color.setHex(curPal[idx % curPal.length]);
            m.opacity = dark ? 0.85 : 0.95;
          });
          pm.size = dark
            ? (isMobile ? 0.32 : 0.24)
            : (isMobile ? 0.48 : 0.38);
          pm.opacity = dark ? 0.8 : 0.92;
          refreshParticleColors();
          droplets.forEach((d, idx) => {
            const dm = d.mesh.material as THREE.MeshPhongMaterial;
            dm.color.setHex(curPal[idx % curPal.length]);
            dm.opacity = dark ? 0.82 : 0.9;
          });
          beams.forEach((b, idx) => {
            const bm = b.material as THREE.MeshBasicMaterial;
            bm.color.setHex(curPal[idx % curPal.length]);
            bm.opacity = dark ? 0.14 : 0.18;
          });
          if (prefersReducedMotion && R) R.render(S, C);
        });
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });

        let maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const updateMaxScroll = () => {
          maxScroll = Math.max(
            1,
            document.documentElement.scrollHeight - window.innerHeight
          );
        };

        function size() {
          if (!R || !cv) return;
          const w = cv.clientWidth || window.innerWidth;
          const h = cv.clientHeight || window.innerHeight;
          R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
          R.setSize(w, h, false);
          C.aspect = w / h;
          C.fov = getCameraFov();
          C.updateProjectionMatrix();
          updateMaxScroll();
        }
        window.addEventListener("resize", size, sig);
        if (typeof ResizeObserver !== "undefined") {
          resizeObs = new ResizeObserver(size);
          resizeObs.observe(cv);
        }
        size();

        let prog = 0;
        let cur = 0;
        let mx = 0;
        let my = 0;
        const t0 = performance.now();

        function sc() {
          prog = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        }
        window.addEventListener("scroll", sc, { passive: true, signal: ac.signal });
        sc();

        if (!isMobile) {
          const onPointerMove = (e: MouseEvent) => {
            mx = (e.clientX / window.innerWidth - 0.5) * 2;
            my = (e.clientY / window.innerHeight - 0.5) * 2;
          };
          window.addEventListener("pointermove", onPointerMove, {
            passive: true,
            signal: ac.signal,
          });
        }

        const frame = () => {
          if (ac.signal.aborted) return;
          if (document.hidden) {
            animId = 0;
            return;
          }
          const t = (performance.now() - t0) / 1000;
          cur += (prog - cur) * 0.08;

          const z = -cur * (LEN - 30);
          C.position.set(
            mx * 1.2 + Math.sin(t * 0.4) * 0.3,
            -my * 0.8 + Math.cos(t * 0.3) * 0.2,
            z
          );
          C.rotation.z = Math.sin(cur * 8) * 0.05 - mx * 0.03;
          C.lookAt(C.position.x * 0.3, C.position.y * 0.3, z - 20);

          rings.forEach((r) => {
            r.rotation.z =
              t * 0.12 * (r.userData.i % 2 ? 1 : -1) + r.userData.i * 0.1;
            const s = 1 + Math.sin(t * 2 + r.userData.i * 0.5) * 0.03;
            r.scale.set(s * ringScale, s * ringScale, 1);
          });

          droplets.forEach((d) => {
            d.mesh.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.65;
            d.mesh.rotation.y = t * 0.4 + d.phase;
            d.mesh.rotation.z = Math.sin(t * 0.7 + d.phase) * 0.14;
          });

          beams.forEach((b, i) => {
            b.rotation.z = Math.sin(t * 0.8 + i) * 0.35;
          });

          if (R) R.render(S, C);
          if (!prefersReducedMotion) {
            animId = requestAnimationFrame(frame);
          }
        };

        document.addEventListener(
          "visibilitychange",
          () => {
            if (!document.hidden && !prefersReducedMotion && !animId && !ac.signal.aborted) {
              animId = requestAnimationFrame(frame);
            }
          },
          sig
        );

        frame();
      }
    };

    const scheduleScene = () => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === "function") {
        const ricId = win.requestIdleCallback(
          () => {
            initThreeScene().catch((error) => {
              rootRef.current?.classList.add("gl-fallback");
              console.warn("WebGL tunnel failed to initialize; showing the CSS fallback.", error);
            });
          },
          { timeout: 600 }
        );
        return () => win.cancelIdleCallback?.(ricId);
      }
      const tid = setTimeout(() => {
        initThreeScene().catch((error) => {
          rootRef.current?.classList.add("gl-fallback");
          console.warn("WebGL tunnel failed to initialize; showing the CSS fallback.", error);
        });
      }, 220);
      return () => clearTimeout(tid);
    };
    const cancelSceneSchedule = scheduleScene();

    return () => {
      ac.abort();
      cancelSceneSchedule();
      if (idleTimer) clearTimeout(idleTimer);
      if (animId) cancelAnimationFrame(animId);
      cleanupCheckout();
      themeObserver?.disconnect();
      resizeObs?.disconnect();
      R?.dispose();
    };
  }, [cms, initialEvents, dataSource]);

  return (
    <div ref={rootRef} className="pulse-home">
      <canvas id="gl" aria-hidden="true"></canvas>
      <div className="shade"></div>

      {/* Navigation */}
      <nav aria-label="Primary navigation">
        <div className="pulse-nav-top">
          <Link href="/" className="logo" style={{ textDecoration: "none", color: "var(--ink)" }}>
            <BrandLogo size={30} />
          </Link>
          <span className="pulse-nav-mobile-toggle">
            <ThemeToggle />
          </span>
        </div>
        <div className="pulse-nav-links">
          <Link
            className="btn ghost"
            href="/events"
            data-nav-active={activeNavHref === "/events" ? "true" : undefined}
            onClick={() => setActiveNavHref("/events")}
          >
            Events
          </Link>
          <Link
            className="btn ghost"
            href="/my-tickets"
            data-nav-active={activeNavHref === "/my-tickets" ? "true" : undefined}
            onClick={() => setActiveNavHref("/my-tickets")}
          >
            My Tickets
          </Link>
          <a
            className="btn ghost"
            href="#sponsors"
            data-nav-active={activeNavHref === "#sponsors" ? "true" : undefined}
            onClick={() => setActiveNavHref("#sponsors")}
          >
            Get Sponsors
          </a>
          <Link
            className="btn ghost"
            href="/dashboard"
            data-nav-active={activeNavHref === "/dashboard" ? "true" : undefined}
            onClick={() => setActiveNavHref("/dashboard")}
          >
            Organizers
          </Link>
          <span className="pulse-nav-desktop-toggle">
            <ThemeToggle />
          </span>
          <Link
            className="btn pulse-nav-list-cta"
            href="/dashboard?action=create"
            data-nav-active={activeNavHref === "/dashboard?action=create" ? "true" : undefined}
            onClick={() => setActiveNavHref("/dashboard?action=create")}
          >
            List your event
          </Link>
        </div>
      </nav>

      {/* Main Content */}
      <main>
        {/* Hero */}
        <section className="hero">
          <div className="kenya-ribbon" style={{ maxWidth: "180px", borderRadius: "99px", marginBottom: "16px" }} />
          {cms.platform.maintenanceMode && (
            <div className="chip" style={{ borderColor: "var(--a)", color: "var(--a)", marginBottom: "12px" }}>
              Scheduled maintenance in progress. Some features may be limited.
            </div>
          )}
          {cms.hero.announcementActive && cms.hero.announcementText && (
            <a
              href={cms.hero.announcementHref || "#events"}
              className="chip"
              style={{ borderColor: "var(--a)", marginBottom: "12px", textDecoration: "none" }}
            >
              {cms.hero.announcementText}
            </a>
          )}
          <h1>
            {cms.hero.headlinePrefix}
            <span className="grad-text">{cms.hero.headlineHighlight}</span>
            {cms.hero.headlineSuffix}
          </h1>
          <p className="lead">{cms.hero.subtitle}</p>
          <div className="row">
            <a className="btn" href="#events">
              {cms.hero.primaryCta}
            </a>
            <Link className="btn ghost" href="/my-tickets?tab=resale">
              Resell Tickets
            </Link>
            <Link className="btn ghost" href="/dashboard?action=create">
              {cms.hero.secondaryCta}
            </Link>
            <a className="btn ghost" href="#sponsors">
              Get Sponsors
            </a>
          </div>
        </section>

        {/* Featured Events Marquee */}
        <section
          id="featured-marquee"
          style={{ paddingTop: "12px", paddingBottom: "28px" }}
          aria-label="Featured Events Marquee"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "12px",
            }}
          >
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--mute)",
              }}
            >
              Featured Events Spotlight
            </span>
            <a
              href="#promote"
              style={{
                fontSize: "12px",
                fontWeight: 600,
                color: "var(--b)",
                textDecoration: "none",
              }}
            >
              Feature your event here →
            </a>
          </div>
          <div className="marquee-wrap">
            <div className="marquee-track" id="feat-marquee-track"></div>
          </div>
        </section>

        {/* Real Coloured Brands Partners Marquee */}
        <PartnersMarquee partners={cms.partners} />

        {/* Events Discovery Grid */}
        <section id="events">
          <h2>What’s popping across Kenya</h2>
          <div className="row" style={{ marginBottom: "10px", gap: "10px" }}>
            <input
              id="home-search"
              type="search"
              aria-label="Search artists, venues, or events"
              placeholder="Search artists, venues, or towns…"
              style={{ maxWidth: "260px" }}
            />
            <select id="county-sel" aria-label="Filter by county" style={{ maxWidth: "200px" }}></select>
            <select id="when-sel" aria-label="Filter by date" style={{ maxWidth: "180px" }}>
              <option value="all">Any Date</option>
              <option value="today">Today</option>
              <option value="weekend">This Weekend</option>
              <option value="month">This Month</option>
            </select>
            <select id="sort-sel" aria-label="Sort events" style={{ maxWidth: "190px" }}>
              <option value="featured">Sort: Featured</option>
              <option value="selling_fast">Sort: Selling Fast</option>
              <option value="soonest">Sort: Soonest Date</option>
              <option value="lowest_price">Sort: Lowest Price</option>
            </select>
          </div>
          <div
            className="row"
            id="cats"
            role="group"
            aria-label="Filter by category"
          ></div>
          <div className="grid" id="grid"></div>
          <div
            id="home-events-cta"
            style={{
              display: "flex",
              justifyContent: "center",
              marginTop: "24px",
            }}
          >
            <Link className="btn" href="/events">
              View More
            </Link>
          </div>
        </section>

        {/* Get Sponsors for Your Event */}
        <section id="sponsors">
          <h2>{cms.sponsorship.heading}</h2>
          <p className="lead">{cms.sponsorship.subtitle}</p>
          <form className="panel" onSubmit={handleSponsorSubmit} style={{ padding: "24px", marginTop: "14px" }}>
            <label>
              Event Name
              <input
                required
                maxLength={120}
                value={spTitle}
                onChange={(e) => setSpTitle(e.target.value)}
                placeholder="Coastline Afrohouse Weekend"
              />
            </label>
            <label>
              Event Category
              <select value={spCat} onChange={(e) => setSpCat(e.target.value)}>
                {Object.keys(EVENT_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              County
              <select value={spCounty} onChange={(e) => setSpCounty(e.target.value)}>
                {KENYAN_COUNTIES.filter((c) => c !== "All Counties").map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Venue
              <input
                required
                maxLength={120}
                value={spVenue}
                onChange={(e) => setSpVenue(e.target.value)}
                placeholder="Mama Ngina Waterfront, Mombasa"
              />
            </label>
            <label>
              Event Date
              <input
                type="date"
                required
                value={spDate}
                onChange={(e) => setSpDate(e.target.value)}
              />
            </label>
            <label>
              Expected Attendance
              <input
                type="number"
                min={20}
                required
                value={spAttendance}
                onChange={(e) => setSpAttendance(e.target.value)}
              />
            </label>
            <label>
              Target Sponsorship (KES)
              <input
                type="number"
                min={0}
                required
                value={spAmount}
                onChange={(e) => setSpAmount(e.target.value)}
              />
            </label>
            <label>
              Contact Person
              <input
                required
                value={spContactName}
                onChange={(e) => setSpContactName(e.target.value)}
                placeholder="Full Name"
              />
            </label>
            <label>
              Phone
              <input
                type="tel"
                required
                value={spContactPhone}
                onChange={(e) => setSpContactPhone(e.target.value)}
                placeholder="Phone"
              />
            </label>
            <label>
              Email Address
              <input
                type="email"
                required
                value={spContactEmail}
                onChange={(e) => setSpContactEmail(e.target.value)}
                placeholder="Email Address"
              />
            </label>
            <label className="full">
              Pitch Deck / Social Link (optional)
              <input
                type="url"
                value={spDeckUrl}
                onChange={(e) => setSpDeckUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
              />
            </label>
            <div className="full" style={{ display: "grid", gap: "8px" }}>
              <span style={{ color: "var(--mute)", fontSize: "13px", fontWeight: 600 }}>
                Target Sponsor Categories
              </span>
              <div className="row" style={{ margin: 0 }}>
                {SPONSORSHIP_CATEGORIES.map((sc) => {
                  const active = spPreferred.includes(sc);
                  return (
                    <button
                      key={sc}
                      type="button"
                      className={`chip${active ? " on" : ""}`}
                      onClick={() => toggleSponsorCategory(sc)}
                      aria-pressed={active}
                    >
                      {sc}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="full">
              Sponsorship Pitch &amp; Brand Visibility
              <textarea
                required
                maxLength={2000}
                value={spPitch}
                onChange={(e) => setSpPitch(e.target.value)}
                placeholder="Describe audience demographics, stage/bar branding rights, VIP hospitality, and digital reach."
              ></textarea>
            </label>
            {spDoneMsg && (
              <div
                className="full"
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  background: "rgba(0, 107, 63, 0.12)",
                  border: "1px solid var(--b)",
                  color: "var(--b)",
                  fontSize: "13px",
                  fontWeight: 600,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <span>{spDoneMsg}</span>
                {spCheckoutId && (
                  <button
                    type="button"
                    onClick={handleVerifySponsorMpesa}
                    disabled={spVerifyBusy}
                    className="btn ghost"
                    style={{ minHeight: "34px", padding: "6px 12px", fontSize: "12px" }}
                  >
                    {spVerifyBusy ? "Checking Safaricom…" : "Verify M-Pesa Status"}
                  </button>
                )}
              </div>
            )}
            <div className="full">
              <button
                className="btn-gradient"
                type="submit"
                disabled={spBusy}
              >
                {spBusy ? "Sending Your Pitch…" : "Submit Pitch"}
              </button>
            </div>
          </form>
        </section>

        {/* Promote and Advertise (scoped to logged-in Organizer Account events) */}
        <section id="promote">
          <h2>Promote and boost your event</h2>
          <p className="lead">
            Sell out weeks ahead of doors. Put your event in front of active ticket buyers across
            Kenya with high-intent search placement, curated weekend features, and instant M-Pesa
            checkout.
          </p>
          <div className="row" style={{ marginTop: "12px", alignItems: "center" }}>
            <a
              href="https://wa.me/13252024009"
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
            >
              WhatsApp Promotion Desk
            </a>
            {authLoaded && isOrganizerReady ? (
              organizerEvents.length === 0 ? (
                <Link href="/dashboard?action=create" className="btn">
                  Promote Now
                </Link>
              ) : null
            ) : (
              <Link
                href="/login?tab=register&next=/dashboard?tab=events"
                className="btn"
              >
                Promote Now
              </Link>
            )}
          </div>
          {authLoaded && isOrganizerReady && organizerEvents.length > 0 && (
            <label style={{ maxWidth: "420px", marginTop: "14px" }}>
              Your event to boost
              <select id="psel" defaultValue={organizerEvents[0]?.id}>
                {organizerEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="pk" id="pk"></div>
        </section>
      </main>

      {/* Footer */}
      <footer>
        <div className="fw">
          <div>
            <div style={{ marginBottom: "8px" }}>
              <BrandLogo size={28} />
            </div>
            <p>{cms.footer.tagline}</p>
            <div style={{ marginTop: "14px" }}>
              <SocialIcons
                socials={cms.footer.socials}
                whatsappPhone={cms.about.contactPhone}
                size={34}
              />
            </div>
          </div>
          <div>
            <b>Explore</b>
            <Link href="/events">Browse Events</Link>
            <Link href="/my-tickets">Find My Tickets</Link>
            <a href="#sponsors">Get Sponsors</a>
            <Link href="/about">About TicketProm</Link>
          </div>
          <div>
            <b>Organizers</b>
            <Link href="/login?tab=register">Create Organizer Account</Link>
            <Link href="/dashboard">Organizer Hub</Link>
            <Link href="/dashboard?action=create">List an Event</Link>
            <a href="#promote">Boost &amp; Promote</a>
          </div>
        </div>
        <p className="cp">{cms.footer.copyright}</p>
      </footer>

      <div className="mp" id="mp" hidden>
        <div className="box" id="mp-box"></div>
      </div>

      <div className="toast" id="toast" role="status"></div>
    </div>
  );
}
