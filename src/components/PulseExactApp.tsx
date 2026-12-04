"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { createCinematic3D } from "./cinematic3d";
import ThemeToggle from "@/components/ui/ThemeToggle";
import BrandLogo from "@/components/ui/BrandLogo";
import PartnersMarquee from "@/components/home/PartnerLogos";
import { DEFAULT_CMS, type SiteCmsData } from "@/lib/cms";
import {
  FALLBACK_SEED_EVENTS,
  EVENT_CATEGORIES,
  KENYAN_COUNTIES,
  matchesDateWindow,
  type DateWindow,
} from "@/lib/events-data";
import {
  SPONSORSHIP_CATEGORIES,
  SPONSORSHIP_FEE_KES,
} from "@/lib/sponsorships";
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
}: {
  cms?: SiteCmsData;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const toastRef = useRef<(m: string) => void>(() => {});
  const isOrganizerReadyRef = useRef(false);
  const organizerEventsRef = useRef<OrganizerEventSummary[]>([]);

  // Organizer Auth State for scoping #promote to the organizer's own events
  const [authUser, setAuthUser] = useState<AuthProfileState | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [organizerEvents, setOrganizerEvents] = useState<OrganizerEventSummary[]>([]);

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
  const [spPayCheckoutId, setSpPayCheckoutId] = useState("");
  const [spPayStatus, setSpPayStatus] = useState<"" | "pending" | "paid" | "failed">("");
  const [spPayReceipt, setSpPayReceipt] = useState("");
  const [spPaySeconds, setSpPaySeconds] = useState(90);
  const [spPayVerifying, setSpPayVerifying] = useState(false);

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
    if (!spPayCheckoutId || spPayStatus !== "pending") return;
    let cancelled = false;

    const countdown = setInterval(() => {
      setSpPaySeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);

    const poll = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/orders/status?checkoutRequestId=${encodeURIComponent(spPayCheckoutId)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.status === "paid") {
          setSpPayStatus("paid");
          setSpPayReceipt(data.mpesaReceipt || "CONFIRMED");
          setSpDoneMsg(
            `KES ${SPONSORSHIP_FEE_KES.toLocaleString()} M-Pesa payment confirmed (Receipt: ${data.mpesaReceipt || "CONFIRMED"}). Our partnerships team will review brand matches within 48 hours.`
          );
          setSpTitle("");
          setSpVenue("");
          setSpDate("");
          setSpDeckUrl("");
          setSpPitch("");
          toastRef.current("Sponsorship fee paid & application submitted!");
        } else if (data.status === "failed" || data.status === "expired") {
          setSpPayStatus("failed");
          toastRef.current("M-Pesa sponsorship payment was cancelled or expired.");
        }
      } catch {
        // ignore transient poll failures
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(countdown);
      clearInterval(poll);
    };
  }, [spPayCheckoutId, spPayStatus]);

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
    setSpBusy(true);
    setSpDoneMsg("");
    setSpPayReceipt("");
    setSpPayStatus("");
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

      if (data.checkoutRequestId) {
        setSpPayCheckoutId(data.checkoutRequestId);
        setSpPaySeconds(90);
        setSpPayStatus("pending");
        toastRef.current(
          data.customerMessage ||
            `M-Pesa prompt sent to ${spContactPhone} for KES ${SPONSORSHIP_FEE_KES.toLocaleString()}.`
        );
      } else {
        setSpTitle("");
        setSpVenue("");
        setSpDate("");
        setSpDeckUrl("");
        setSpPitch("");
        setSpDoneMsg(
          "Application received! Our partnerships team reviews brand matches within 48 hours."
        );
        toastRef.current("Sponsorship application submitted!");
      }
    } catch (err) {
      toastRef.current(
        err instanceof Error ? err.message : "Failed to submit application."
      );
    } finally {
      setSpBusy(false);
    }
  };

  const handleVerifySponsorPayment = async () => {
    if (!spPayCheckoutId) return;
    setSpPayVerifying(true);
    try {
      const res = await fetch("/api/orders/verify-mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRequestId: spPayCheckoutId }),
      });
      const data = await res.json();
      if (data.status === "paid") {
        setSpPayStatus("paid");
        setSpPayReceipt(data.mpesaReceipt || "CONFIRMED");
        setSpDoneMsg(
          `KES ${SPONSORSHIP_FEE_KES.toLocaleString()} M-Pesa payment confirmed (Receipt: ${data.mpesaReceipt || "CONFIRMED"}). Our partnerships team will review brand matches within 48 hours.`
        );
        setSpTitle("");
        setSpVenue("");
        setSpDate("");
        setSpDeckUrl("");
        setSpPitch("");
        toastRef.current("M-Pesa payment confirmed!");
      } else {
        toastRef.current(data.message || "Payment is still pending confirmation.");
      }
    } catch {
      toastRef.current("Could not check M-Pesa status right now.");
    } finally {
      setSpPayVerifying(false);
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
      posterUrl?: string | null;
      featuredOverride?: boolean;
      desc: string;
      tiers: Tier[];
    }

    let cat = "All";
    let county = "All Counties";
    let dateWindow: DateWindow = "all";
    const affiliateCode =
      new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() ||
      "";
    let events: PulseEvent[] = FALLBACK_SEED_EVENTS;

    function syncEvents() {
      fetch("/api/events")
        .then((res) => res.json())
        .then((data) => {
          if (data?.success && Array.isArray(data.events)) {
            events = data.events;
            render();
            if (BG.isOpen()) show();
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

    const KENYA_TILE_GRADIENTS = [
      "linear-gradient(135deg, rgba(200,16,46,0.48), rgba(11,13,12,0.92))",
      "linear-gradient(135deg, rgba(248,246,240,0.22), rgba(11,13,12,0.92))",
      "linear-gradient(135deg, rgba(0,107,63,0.48), rgba(11,13,12,0.92))",
    ];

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
          .map((e) => {
            const safePoster = sanitizeUrl(e.posterUrl);
            const badgeText =
              e.promo >= 2 ? "Featured" : e.promo === 1 ? "Boosted" : "Upcoming";
            return `<a class="feat-marquee-card" href="#event-${esc(e.id)}">
              <div class="kenya-ribbon"></div>
              <div class="${safePoster ? "" : "kenya-flag-cover"}" style="height:120px;padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;color:#ffffff;${
                safePoster
                  ? `background:linear-gradient(to top,rgba(11,13,12,.86) 0%,rgba(11,13,12,.25) 60%,transparent 100%),linear-gradient(135deg,rgba(11,13,12,.52) 0%,rgba(200,16,46,.28) 50%,rgba(0,107,63,.34) 100%),url('${esc(
                      safePoster
                    )}') center/cover`
                  : ""
              }">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,0.16)">${esc(
                    e.cat
                  )}</span>
                  <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:#ffffff;color:#0b0d0c">${badgeText}</span>
                </div>
                <div style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:15px;line-height:1.2">${esc(
                  e.title
                )}</div>
              </div>
              <div style="padding:12px 14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--mute)">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:165px">${esc(
                  e.venue
                )}</span>
                <b style="color:var(--ink);white-space:nowrap">KES ${f(min(e))}</b>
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
          return matchCat && matchCounty && matchDate;
        })
        .sort((a, b) => b.promo - a.promo);

      const gridEl = $("#grid");
      if (gridEl) {
        gridEl.innerHTML = list.length
          ? list
              .map((e) => {
                const safePoster = sanitizeUrl(e.posterUrl);
                return `<article class="ev" data-id="${esc(
                  e.id
                )}"><div class="kenya-ribbon"></div><div class="art${
                  safePoster ? "" : " kenya-flag-cover"
                }" style="${
                  safePoster
                    ? `background:linear-gradient(to top,rgba(11,13,12,.86) 0%,rgba(11,13,12,.25) 60%,transparent 100%),linear-gradient(135deg,rgba(11,13,12,.52) 0%,rgba(200,16,46,.28) 50%,rgba(0,107,63,.34) 100%),url('${esc(
                        safePoster
                      )}') center/cover`
                    : ""
                }">${esc(e.title)}${
                  e.promo > 1
                    ? '<span class="badge">Featured</span>'
                    : e.promo
                    ? '<span class="badge">Boosted</span>'
                    : ""
                }</div><div class="bd"><b>${esc(e.cat)}</b><span>${esc(
                  e.date
                )}</span><span>${esc(e.venue)}</span><span>From KES ${f(
                  min(e)
                )}</span><div class="more"><span>${esc(
                  (e.desc || "").slice(0, 160)
                )}</span><span>${e.tiers
                  .map((t) => `${esc(t.n)} KES ${f(t.p)}`)
                  .join(
                    ", "
                  )}</span><div class="row" style="margin-top:4px"><a class="btn ghost" href="/events/${esc(
                  e.slug || e.id
                )}" style="font-size:12px;padding:6px 12px;min-height:34px">Full Event Page</a></div></div><div class="row"><button class="btn ghost" data-m="1" aria-expanded="false">Details</button><button class="btn" data-o="1">Get Tickets</button></div></div></article>`;
              })
              .join("")
          : '<p class="lead">Nothing under this filter right now — try another county or date.</p>';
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
          return;
        }
        if ((e.target as HTMLElement).closest("[data-o]")) {
          window.location.hash = `event-${a.dataset.id}`;
        }
      },
      sig
    );

    /* ── 3D Ultra-Realistic Cinematic Backgrounds ── */
    const BG = createCinematic3D(
      $("#bgw")!,
      $("#bg2") as HTMLCanvasElement,
      $("#gl"),
      $("#dv")
    );

    /* ── Show Event Modal Page (Back-button friendly via URL hash) ── */
    function show() {
      const m = window.location.hash.match(/^#event-([a-zA-Z0-9_-]+)$/);
      const e = m ? byId(m[1]) : undefined;
      const d = $("#dv");
      if (!d) return;

      if (!e) {
        d.hidden = true;
        BG.off();
        return;
      }

      d.hidden = false;
      d.scrollTop = 0;
      BG.on(e);

      const safePoster = sanitizeUrl(e.posterUrl);
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${e.venue}, ${e.county || "Kenya"}`
      )}`;
      const faqsHtml = cms.faqs
        .map(
          (fq) =>
            `<details style="border-bottom:1px solid rgba(255,255,255,.14);padding:10px 0"><summary style="cursor:pointer;font-weight:600">${esc(
              fq.question
            )}</summary><p style="margin:6px 0 0;color:#c7d0ca;font-size:14px">${esc(
              fq.answer
            )}</p></details>`
        )
        .join("");

      const dvin = $("#dvin");
      if (dvin) {
        dvin.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><button class="btn ghost" id="close" style="color:#fff;border-color:rgba(255,255,255,.25)">← Back</button><div class="row" style="margin:0"><a class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.25)" href="/api/events/${esc(
          e.slug || e.id
        )}/ics">Save Date (.ics)</a><a class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.25)" href="/events/${esc(
          e.slug || e.id
        )}">Full Page</a></div></div><div class="row" style="margin-top:22px"><span class="chip" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">${esc(
          e.cat
        )}</span>${
          e.promo
            ? '<span class="chip" style="background:#fff;color:#0b0d0c">Featured</span>'
            : ""
        }</div><h2 style="color:#fff">${esc(
          e.title
        )}</h2><div class="row"><span class="chip" style="background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.2)">${esc(
          e.date
        )}</span><a class="chip" href="${esc(
          mapsUrl
        )}" target="_blank" rel="noopener noreferrer" style="background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.2);text-decoration:none">${esc(
          e.venue
        )} (Map)</a></div><p class="lead">${esc(e.desc || "")}</p>${
          safePoster
            ? `<div class="panel" style="padding:0;overflow:hidden"><div class="kenya-ribbon"></div><img src="${esc(
                safePoster
              )}" alt="${esc(
                e.title
              )}" style="width:100%;max-height:320px;object-fit:cover;display:block" /></div>`
            : ""
        }<h3 style="color:#fff;margin-top:22px">Highlights</h3><div class="tiles">${(
          e.desc || ""
        )
          .split(". ")
          .filter(Boolean)
          .concat([e.venue, e.date])
          .slice(0, 3)
          .map(
            (t, i) =>
              `<div class="tile" style="background:${
                KENYA_TILE_GRADIENTS[i % KENYA_TILE_GRADIENTS.length]
              }">${esc(t.replace(/\.$/, ""))}</div>`
          )
          .join(
            ""
          )}</div><div class="panel"><div class="kenya-ribbon" style="margin-bottom:10px;border-radius:4px"></div>${e.tiers
          .map(
            (t, i) =>
              `<div class="tier"><div><b>${esc(t.n)}</b><div class="left">${
                t.l > 0 ? `${f(t.l)} passes remaining` : "Sold out"
              }</div></div><span class="p">KES ${f(
                t.p
              )}</span><button class="btn buy" data-i="${i}"${
                t.l > 0 ? "" : " disabled"
              }>${t.l > 0 ? "Pay with M-Pesa" : "Sold Out"}</button></div>`
          )
          .join(
            ""
          )}</div><div class="panel" style="margin-top:16px"><h3>Frequently Asked Questions</h3>${faqsHtml}</div><div class="row" style="margin-top:20px"><button class="btn ghost" id="wa" style="color:#fff;border-color:rgba(255,255,255,.25)">Share on WhatsApp</button><button class="btn ghost" id="lite" style="color:#fff;border-color:rgba(255,255,255,.25)">Lite mode: ${
          BG.isLite() ? "on" : "off"
        }</button><a class="btn ghost" href="#promote" id="pr" style="color:#fff;border-color:rgba(255,255,255,.25)">Boost this event</a></div>`;
      }
      d.dataset.id = e.id;
    }

    $("#dv")?.addEventListener(
      "click",
      (ev) => {
        const dvEl = $("#dv");
        const e = dvEl?.dataset.id ? byId(dvEl.dataset.id) : undefined;
        if (!e) return;

        const target = ev.target as HTMLElement;
        if (target.closest("#close")) {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            window.location.hash = "events";
          }
        }
        if (target.closest("#lite")) {
          const lo = BG.lite();
          const liteBtn = target.closest("#lite");
          if (liteBtn) liteBtn.textContent = `Lite mode: ${lo ? "on" : "off"}`;
        }
        const b = target.closest(".buy") as HTMLElement | null;
        if (b && b.dataset.i) {
          const t = e.tiers[+b.dataset.i];
          pay({
            mode: "ticket",
            label: `${e.title} — ${t.n}`,
            unitAmount: t.p,
            maxQty: Math.min(10, Math.max(1, t.l)),
            eventId: e.id,
            tierId: t.id,
            tierName: t.n,
            onSuccess: (receipt) => {
              show();
              toast(`Sorted! M-Pesa receipt ${receipt || "CONFIRMED"}. Pass issued.`);
              syncEvents();
            },
          });
        }
        if (target.closest("#wa")) {
          const m = `Check out ${e.title} (${e.date}, ${e.venue}) on TicketProm: ${window.location.href}`;
          try {
            navigator.clipboard.writeText(m);
          } catch {
            // ignore
          }
          try {
            window.open(`https://wa.me/?text=${encodeURIComponent(m)}`, "_blank");
          } catch {
            // ignore
          }
          toast("WhatsApp invite ready to share.");
        }
        if (target.closest("#pr")) {
          const psel = $("#psel") as HTMLSelectElement | null;
          if (psel) psel.value = e.id;
          if (dvEl) dvEl.hidden = true;
        }
      },
      sig
    );

    window.addEventListener("hashchange", show, sig);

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
    let countdownTimer: ReturnType<typeof setInterval> | null = null;

    function cleanupCheckout() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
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
              <span class="chip" style="font-size:11px;padding:2px 10px">Lipa na M-Pesa</span>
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
                        } — KES ${f(config.unitAmount * (i + 1))}</option>`
                    )
                    .join("")}
                </select>
              </label>
              <div style="display:grid;gap:6px;font-size:13px;color:var(--mute)">
                Promo code (optional)
                <div style="display:flex;gap:8px">
                  <input id="pcode" type="text" placeholder="e.g. NAIROBI20" style="flex:1;text-transform:uppercase;font-family:monospace" />
                  <button class="btn ghost" id="papply" type="button" style="min-height:40px;padding:6px 14px;font-size:12px">Apply</button>
                </div>
                <span id="pmsg" style="font-size:12px;color:var(--b)"></span>
              </div>`
            : ""
        }
        <label style="display:grid;gap:6px;font-size:13px;color:var(--mute);margin-top:4px">
          M-Pesa mobile number
          <input id="ph" type="tel" inputmode="tel" autocomplete="tel" placeholder="0712 345 678" value="${esc(
            savedPhone
          )}" style="width:100%" />
        </label>
        ${
          isTicket
            ? `<label style="display:grid;gap:6px;font-size:13px;color:var(--mute)">
                Email for pass &amp; PDF (optional)
                <input id="em" type="email" autocomplete="email" placeholder="you@example.com" style="width:100%" />
              </label>`
            : ""
        }
        <div id="me" style="color:var(--a);font-size:13px;min-height:18px;line-height:1.4"></div>
        <button class="btn" id="go" style="width:100%;font-weight:700">Pay KES ${f(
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
        if (goBtn) goBtn.textContent = `Pay KES ${f(total)}`;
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
        const v = (phoneInput?.value || "").trim().replace(/[\s-]/g, "");
        const me = $("#me");
        const qty = Number(qtySel?.value || 1);
        const totalAmt = Math.max(0, config.unitAmount * qty - appliedDiscount);

        if (!/^(\+?254|0)?[17]\d{8}$/.test(v)) {
          if (me) me.textContent = "Enter a valid Safaricom or Airtel number (e.g. 0712 345 678).";
          return;
        }

        if (me) me.textContent = "";
        try {
          localStorage.setItem("pulse_phone", v);
        } catch {
          // ignore
        }
        if (goBtn) {
          goBtn.disabled = true;
          goBtn.textContent = "Sending M-Pesa prompt…";
        }

        try {
          const endpoint = isTicket ? "/api/checkout" : "/api/promotions/checkout";
          const emailInput = $("#em") as HTMLInputElement | null;
          const buyerEmailVal = (emailInput?.value || "").trim() || undefined;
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
            renderAwaitingPin(data.checkoutRequestId, data.phone || v, data.amount ?? totalAmt, config);
          }
        } catch (err) {
          if (me) me.textContent = err instanceof Error ? err.message : "Checkout error.";
          if (goBtn) {
            goBtn.disabled = false;
            goBtn.textContent = `Lock In Spot • KES ${f(totalAmt)}`;
          }
        }
      });
    }

    function renderAwaitingPin(
      checkoutRequestId: string,
      phone: string,
      totalAmt: number,
      config: PayConfig
    ) {
      const mpBox = $("#mp-box");
      if (!mpBox) return;

      toast(`Check your phone (${phone}) — enter your M-Pesa PIN.`);

      mpBox.innerHTML = `
        <div style="text-align:center;display:grid;gap:14px;padding:8px 0">
          <div style="display:flex;justify-content:center;margin:6px 0">
            <div class="mpesa-pulse-ring"></div>
          </div>
          <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:20px;margin:0">Check Your Phone for M-Pesa</h3>
          <p style="color:var(--mute);font-size:13px;margin:0;line-height:1.5">
            Approve the STK prompt on <b style="color:var(--ink)">${esc(phone)}</b> for <b style="color:var(--b)">KES ${f(totalAmt)}</b>.
          </p>
          <div style="font-size:12px;color:var(--mute);display:flex;align-items:center;justify-content:center;gap:6px">
            Waiting for Safaricom (<span id="mp-timer">60</span>s)
          </div>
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
          } else {
            verifyBtn.disabled = false;
            verifyBtn.textContent = "Still pending — tap to re-check";
          }
        } catch {
          verifyBtn.disabled = false;
          verifyBtn.textContent = "Verify M-Pesa Status";
        }
      });

      let seconds = 60;
      countdownTimer = setInterval(() => {
        seconds--;
        if (seconds === 45 && verifyBtn) {
          verifyBtn.style.display = "inline-flex";
        }
        const timerEl = $("#mp-timer");
        if (timerEl) timerEl.textContent = String(seconds);
        if (seconds <= 0) {
          cleanupCheckout();
          if (mpBox) {
            mpBox.innerHTML = `
              <div style="text-align:center;display:grid;gap:12px">
                <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:20px;margin:0">Still Waiting on M-Pesa</h3>
                <p style="color:var(--mute);font-size:13px;margin:0">If you entered your PIN, tap Verify below or try again.</p>
                <button class="btn" id="mp-verify-to">Verify M-Pesa Status</button>
                <button class="btn ghost" id="mp-retry">Try again</button>
                <button class="btn ghost" id="mp-close-timeout">Close</button>
              </div>
            `;
            $("#mp-verify-to")?.addEventListener("click", async () => {
              const r = await fetch("/api/orders/verify-mpesa", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ checkoutRequestId }),
              });
              const d = await r.json();
              if (d.status === "paid") renderPaidSuccess(d, config);
              else toast(d.message || "Payment not confirmed yet.");
            });
            $("#mp-retry")?.addEventListener("click", () => resetModalView(config));
            $("#mp-close-timeout")?.addEventListener("click", () => {
              const mp = $("#mp");
              if (mp) mp.hidden = true;
            });
          }
        }
      }, 1000);

      pollTimer = setInterval(async () => {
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
            cleanupCheckout();
            if (mpBox) {
              mpBox.innerHTML = `
                <div style="text-align:center;display:grid;gap:12px">
                  <h3 style="font-family:'JetBrains Mono',monospace;font-weight:800;font-size:20px;margin:0">Payment Not Completed</h3>
                  <p style="color:var(--mute);font-size:13px;margin:0">The M-Pesa prompt was cancelled or declined.</p>
                  <button class="btn" id="mp-retry">Try again</button>
                  <button class="btn ghost" id="mp-close-fail">Close</button>
                </div>
              `;
              $("#mp-retry")?.addEventListener("click", () => resetModalView(config));
              $("#mp-close-fail")?.addEventListener("click", () => {
                const mp = $("#mp");
                if (mp) mp.hidden = true;
              });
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
      pkEl.innerHTML = activePackages
        .map(
          (k, i) =>
            `<div class="panel"><div class="kenya-ribbon" style="margin-bottom:10px;border-radius:4px"></div><h3>${esc(
              k.name
            )}</h3><div class="price"><small style="font:600 16px DM Sans,sans-serif">KES</small> ${f(
              k.price_kes
            )}</div><ul>${k.features
              .map((x) => `<li>${esc(x)}</li>`)
              .join("")}</ul><button class="btn" data-k="${i}">Activate ${esc(
              k.name
            )}</button></div>`
        )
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
    show();
    syncEvents();

    /* ── 3D Kenyan Flag Tunnel in Three.js (Light White & Dark Obsidian reactive) ── */
    const cv = $("#gl") as HTMLCanvasElement | null;
    let R: THREE.WebGLRenderer | null = null;
    let animId: number;
    let themeObserver: MutationObserver | null = null;

    if (cv) {
      try {
        R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      } catch {
        // fallback handled by CSS background
      }

      if (R) {
        R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const S = new THREE.Scene();

        const isDark = () =>
          document.documentElement.getAttribute("data-theme") === "dark";

        const applySceneTheme = () => {
          const dark = isDark();
          const bgHex = dark ? 0x090b0a : 0xffffff;
          S.background = new THREE.Color(bgHex);
          S.fog = new THREE.FogExp2(bgHex, dark ? 0.012 : 0.0072);
        };
        applySceneTheme();

        const C = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
        const LEN = 420;
        const N = 56;
        const rings: THREE.Mesh[] = [];
        const beams: THREE.Mesh[] = [];

        const lightPalette = [0x0b0d0c, 0xc8102e, 0x006b3f];
        const darkPalette = [0xc8102e, 0xf8f6f0, 0x16a34a];
        const getPalette = () => (isDark() ? darkPalette : lightPalette);

        const pal = getPalette();
        for (let i = 0; i < N; i++) {
          const r = new THREE.Mesh(
            new THREE.TorusGeometry(9 + Math.sin(i * 0.7) * 1.5, 0.085, 8, 72),
            new THREE.MeshBasicMaterial({
              color: pal[i % pal.length],
              transparent: true,
              opacity: isDark() ? 0.68 : 0.62,
            })
          );
          r.position.z = -i * (LEN / N);
          r.userData.i = i;
          S.add(r);
          rings.push(r);
        }

        const pc = 1400;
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
          const rd = 3 + Math.random() * 16;
          pp[j * 3] = Math.cos(a) * rd;
          pp[j * 3 + 1] = Math.sin(a) * rd;
          pp[j * 3 + 2] = -Math.random() * LEN;
        }
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.BufferAttribute(pp, 3));
        pg.setAttribute("color", new THREE.BufferAttribute(pColors, 3));
        refreshParticleColors();

        const pm = new THREE.PointsMaterial({
          size: isDark() ? 0.15 : 0.22,
          transparent: true,
          opacity: isDark() ? 0.72 : 0.78,
          vertexColors: true,
          depthWrite: false,
        });
        S.add(new THREE.Points(pg, pm));

        for (let k = 0; k < 7; k++) {
          const b = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 2.6, 60, 16, 1, true),
            new THREE.MeshBasicMaterial({
              color: pal[k % pal.length],
              transparent: true,
              opacity: isDark() ? 0.14 : 0.12,
              depthWrite: false,
              side: THREE.DoubleSide,
            })
          );
          b.position.set((k - 3) * 4, -6, -LEN - 10);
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
            m.opacity = dark ? 0.68 : 0.62;
          });
          pm.size = dark ? 0.15 : 0.22;
          pm.opacity = dark ? 0.72 : 0.78;
          refreshParticleColors();
          beams.forEach((b, idx) => {
            const bm = b.material as THREE.MeshBasicMaterial;
            bm.color.setHex(curPal[idx % curPal.length]);
            bm.opacity = dark ? 0.14 : 0.12;
          });
        });
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });

        function size() {
          if (!R) return;
          R.setSize(window.innerWidth, window.innerHeight, false);
          C.aspect = window.innerWidth / window.innerHeight;
          C.updateProjectionMatrix();
        }
        window.addEventListener("resize", size, sig);
        size();

        let prog = 0;
        let cur = 0;
        let mx = 0;
        let my = 0;
        const t0 = performance.now();

        function sc() {
          const h = document.documentElement.scrollHeight - window.innerHeight;
          prog = h > 0 ? Math.min(1, window.scrollY / h) : 0;
        }
        window.addEventListener("scroll", sc, { passive: true, signal: ac.signal });
        sc();

        const onPointerMove = (e: MouseEvent) => {
          mx = (e.clientX / window.innerWidth - 0.5) * 2;
          my = (e.clientY / window.innerHeight - 0.5) * 2;
        };
        window.addEventListener("pointermove", onPointerMove, sig);

        const frame = () => {
          if (BG.isOpen()) {
            animId = requestAnimationFrame(frame);
            return;
          }
          const t = (performance.now() - t0) / 1000;
          cur += (prog - cur) * 0.06;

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
            r.scale.set(s, s, 1);
          });

          beams.forEach((b, i) => {
            b.rotation.z = Math.sin(t * 0.8 + i) * 0.35;
          });

          if (R) R.render(S, C);
          animId = requestAnimationFrame(frame);
        };
        frame();
      }
    }

    return () => {
      ac.abort();
      cancelAnimationFrame(animId);
      cleanupCheckout();
      themeObserver?.disconnect();
      BG.destroy();
      R?.dispose();
    };
  }, [cms]);

  return (
    <div ref={rootRef} className="pulse-home">
      <canvas id="gl" aria-hidden="true"></canvas>
      <div className="shade"></div>

      <div id="bgw" className="bgw" hidden>
        <canvas id="bg2" aria-hidden="true"></canvas>
        <div className="g2"></div>
        <div className="v2"></div>
      </div>

      {/* Navigation */}
      <nav>
        <Link href="/" className="logo" style={{ textDecoration: "none", color: "var(--ink)" }}>
          <BrandLogo size={32} />
        </Link>
        <span className="row" style={{ margin: 0, alignItems: "center" }}>
          <Link className="btn ghost" href="/events" style={{ padding: "8px 14px", minHeight: "38px" }}>
            Events
          </Link>
          <Link className="btn ghost" href="/my-tickets" style={{ padding: "8px 14px", minHeight: "38px" }}>
            My Tickets
          </Link>
          <a className="btn ghost" href="#sponsors" style={{ padding: "8px 14px", minHeight: "38px" }}>
            Get Sponsors
          </a>
          <Link className="btn ghost" href="/dashboard" style={{ padding: "8px 14px", minHeight: "38px" }}>
            Organizers
          </Link>
          <ThemeToggle />
          <Link className="btn" href="/dashboard?action=create">
            List your event
          </Link>
        </span>
      </nav>

      {/* Main Content */}
      <main>
        {/* Hero */}
        <section className="hero">
          <div className="kenya-ribbon" style={{ maxWidth: "180px", borderRadius: "99px", marginBottom: "16px" }} />
          {cms.platform.maintenanceMode && (
            <div className="chip" style={{ borderColor: "var(--a)", color: "var(--a)", marginBottom: "12px" }}>
              Scheduled maintenance in progress — some features may be limited.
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
          <span className="hero-eyebrow">{cms.hero.eyebrow}</span>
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
          <div className="row" style={{ marginBottom: "10px" }}>
            <select id="county-sel" aria-label="Filter by county" style={{ maxWidth: "220px" }}></select>
            <select id="when-sel" aria-label="Filter by date" style={{ maxWidth: "200px" }}>
              <option value="all">Any Date</option>
              <option value="today">Today</option>
              <option value="weekend">This Weekend</option>
              <option value="month">This Month</option>
            </select>
          </div>
          <div
            className="row"
            id="cats"
            role="group"
            aria-label="Filter by category"
          ></div>
          <div className="grid" id="grid"></div>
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
                placeholder="Brian Ochieng"
              />
            </label>
            <label>
              Phone Number
              <input
                type="tel"
                required
                value={spContactPhone}
                onChange={(e) => setSpContactPhone(e.target.value)}
                placeholder="0712 345 678"
              />
            </label>
            <label>
              Contact Email
              <input
                type="email"
                required
                value={spContactEmail}
                onChange={(e) => setSpContactEmail(e.target.value)}
                placeholder="partnerships@yourevent.co.ke"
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
            <div
              className="full"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                padding: "12px 14px",
                borderRadius: "12px",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                fontSize: "13px",
              }}
            >
              <span style={{ color: "var(--mute)" }}>
                Application review &amp; brand matching fee (charged via M-Pesa STK Push to your contact number):
              </span>
              <strong style={{ fontFamily: "'JetBrains Mono', monospace", color: "var(--ink)" }}>
                KES {SPONSORSHIP_FEE_KES.toLocaleString()}
              </strong>
            </div>
            {spPayStatus === "pending" && (
              <div
                className="full"
                style={{
                  padding: "14px",
                  borderRadius: "12px",
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                    Enter M-Pesa PIN on {spContactPhone}
                  </strong>
                  <span style={{ fontSize: "12px", color: "var(--mute)", fontFamily: "'JetBrains Mono', monospace" }}>
                    {spPaySeconds}s
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "12px", color: "var(--mute)" }}>
                  Approve the KES {SPONSORSHIP_FEE_KES.toLocaleString()} STK prompt on your phone to finalize your sponsorship listing.
                </p>
                <div className="row" style={{ margin: 0 }}>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={handleVerifySponsorPayment}
                    disabled={spPayVerifying}
                    style={{ minHeight: "36px", padding: "6px 12px", fontSize: "12px" }}
                  >
                    {spPayVerifying ? "Checking…" : "Check M-Pesa Status"}
                  </button>
                </div>
              </div>
            )}
            {spPayStatus === "failed" && (
              <div
                className="full"
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  background: "rgba(200, 16, 46, 0.1)",
                  border: "1px solid var(--a)",
                  color: "var(--a)",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                M-Pesa payment was cancelled or declined. Check your number and submit again to pay KES{" "}
                {SPONSORSHIP_FEE_KES.toLocaleString()}.
              </div>
            )}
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
                }}
              >
                {spDoneMsg}
                {spPayReceipt ? ` • Receipt: ${spPayReceipt}` : ""}
              </div>
            )}
            <div className="full">
              <button
                className="btn-gradient"
                type="submit"
                disabled={spBusy || spPayStatus === "pending"}
              >
                {spBusy
                  ? "Sending M-Pesa STK Push…"
                  : spPayStatus === "pending"
                  ? "Waiting for M-Pesa PIN…"
                  : `Submit & Pay KES ${SPONSORSHIP_FEE_KES.toLocaleString()} via M-Pesa`}
              </button>
            </div>
          </form>
        </section>

        {/* Promote and Advertise (scoped to logged-in Organizer Account events) */}
        <section id="promote">
          <h2>Boost &amp; sell out faster</h2>
          <p className="lead">
            Pick an event from your organizer account, choose a spotlight package, and pay via M-Pesa.
          </p>
          {!authLoaded ? (
            <p className="lead" style={{ fontSize: "13px", marginTop: "8px" }}>
              Checking organizer account…
            </p>
          ) : isOrganizerReady ? (
            organizerEvents.length > 0 ? (
              <label style={{ maxWidth: "420px", marginTop: "10px" }}>
                Your event to boost
                <select id="psel" defaultValue={organizerEvents[0]?.id}>
                  {organizerEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div
                className="panel"
                style={{
                  padding: "16px 20px",
                  marginTop: "12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <span style={{ fontSize: "13px", color: "var(--mute)" }}>
                  No listed events found under your account yet. List an event first to promote it.
                </span>
                <Link href="/dashboard?action=create" className="btn" style={{ minHeight: "36px", padding: "6px 14px", fontSize: "12px" }}>
                  List Event in Dashboard
                </Link>
              </div>
            )
          ) : (
            <div
              className="panel"
              style={{
                padding: "16px 20px",
                marginTop: "12px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <span style={{ fontSize: "13px", color: "var(--mute)" }}>
                Sign in or create an organizer account to promote one of your listed events.
              </span>
              <Link
                href="/login?tab=register&next=/dashboard?tab=events"
                className="btn ghost"
                style={{ minHeight: "36px", padding: "6px 14px", fontSize: "12px" }}
              >
                Organizer Sign In / Sign Up
              </Link>
            </div>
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

      <div
        className="dv"
        id="dv"
        hidden
        role="dialog"
        aria-modal="true"
        aria-label="Event details"
      >
        <div className="in" id="dvin"></div>
      </div>

      <div className="mp" id="mp" hidden>
        <div className="box" id="mp-box"></div>
      </div>

      <div className="toast" id="toast" role="status"></div>
    </div>
  );
}
