"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Mail, Sparkles } from "lucide-react";
import { formatKES } from "@/lib/format";

interface AdminAiBrief {
  provider: string;
  headline: string;
  healthScore: number;
  highlights: string[];
  risks: Array<{
    severity: "high" | "medium" | "low";
    title: string;
    detail: string;
    targetTab?: string;
  }>;
  submissionFlags: Array<{
    eventId: string;
    title: string;
    status: "ready" | "needs_review";
    notes: string[];
  }>;
  recommendedActions: Array<{
    label: string;
    detail: string;
    tab: string;
  }>;
}

export interface OverviewData {
  kpis: {
    grossRevenueKes: number;
    ticketRevenueKes: number;
    promoRevenueKes: number;
    sponsorshipRevenueKes?: number;
    resaleRevenueKes?: number;
    totalTicketsIssued: number;
    checkedInCount: number;
    validCount: number;
    totalSold: number;
    totalCapacity: number;
    publishedEventsCount: number;
    pendingReviewsCount: number;
    activePromosCount: number;
    pendingOrdersCount: number;
  };
  pendingReviews: Array<{
    id: string;
    title: string;
    category: string;
    venue: string;
    starts_at: string;
    submitted_by_email?: string | null;
  }>;
  events: Array<{
    id: string;
    title: string;
    status: string;
    promo_level: number;
    ticket_tiers?: Array<{
      id: string;
      name: string;
      price_kes: number;
      capacity: number;
      sold: number;
      reserved: number;
    }>;
  }>;
  recentAudit: Array<{
    id: number;
    actor_email?: string | null;
    action: string;
    entity_type?: string | null;
    entity_id?: string | null;
    created_at: string;
  }>;
  readiness?: {
    database: "ok" | "unconfigured" | "error";
    storageBucketReady: boolean;
    publishedEventsCount: number;
    mpesa: {
      configured: boolean;
      env: string;
      callbackUrlSet: boolean;
      callbackAuthConfigured: boolean;
    };
    smsConfigured: boolean;
    emailConfigured: boolean;
    emailProvider?: "resend" | "smtp" | "none";
    emailWarning?: string | null;
    cronSecretConfigured: boolean;
    ai?: {
      provider: string;
      externalConfigured: boolean;
      model: string;
    };
  };
}

export default function AdminOverviewTab({
  data,
  onApproveEvent,
  onRejectEvent,
  onNavigate,
  onExpireStale,
}: {
  data: OverviewData | null;
  onApproveEvent: (id: string) => void;
  onRejectEvent: (id: string) => void;
  onNavigate: (tab: string) => void;
  onExpireStale: () => void;
}) {
  const [aiBrief, setAiBrief] = useState<AdminAiBrief | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [testEmailSending, setTestEmailSending] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState("");
  const [testEmailFailed, setTestEmailFailed] = useState(false);
  const [testAiLoading, setTestAiLoading] = useState(false);
  const [testAiStatus, setTestAiStatus] = useState("");

  const handleTestAi = async () => {
    setTestAiLoading(true);
    setTestAiStatus("");
    try {
      const res = await fetch("/api/admin/ai-test", { method: "POST" });
      const json = await res.json();
      if (res.ok && json.ok) {
        setTestAiStatus(
          `AI active via ${json.provider.toUpperCase()} (${json.model}) in ${json.latencyMs}ms.`
        );
      } else {
        setTestAiStatus(json.error || "Gemini connection test failed.");
      }
    } catch {
      setTestAiStatus("Network error testing Gemini AI.");
    } finally {
      setTestAiLoading(false);
    }
  };

  const fetchAiBrief = async () => {
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/admin-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (res.ok && json?.insights) {
        setAiBrief(json.insights);
      }
    } catch {
      // Non-blocking
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (data && !aiBrief && !aiLoading) {
      fetchAiBrief().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(data)]);

  const handleSendTestEmail = async () => {
    setTestEmailSending(true);
    setTestEmailStatus("");
    setTestEmailFailed(false);
    try {
      const res = await fetch("/api/admin/email-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (res.ok) {
        setTestEmailFailed(false);
        setTestEmailStatus(
          `Test confirmation sent via ${json.provider} to ${json.recipient}${json.simulated ? " (simulated)" : ""}.`
        );
      } else {
        setTestEmailFailed(true);
        setTestEmailStatus(json.error || "Email test failed.");
      }
    } catch {
      setTestEmailFailed(true);
      setTestEmailStatus("Network error running email test.");
    } finally {
      setTestEmailSending(false);
    }
  };

  if (!data) {
    return (
      <div className="panel p-8 text-center text-sm text-[var(--mute)]">
        Loading live platform analytics…
      </div>
    );
  }

  const { kpis, pendingReviews, events, recentAudit, readiness } = data;
  const checkInPct =
    kpis.totalTicketsIssued > 0
      ? Math.round((kpis.checkedInCount / kpis.totalTicketsIssued) * 100)
      : 0;
  const capacityPct =
    kpis.totalCapacity > 0
      ? Math.round((kpis.totalSold / kpis.totalCapacity) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Gross Platform Revenue
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {formatKES(kpis.grossRevenueKes)}
          </div>
          <div className="text-xs text-[var(--mute)] mt-1">
            Tickets: {formatKES(kpis.ticketRevenueKes)} • Promos: {formatKES(kpis.promoRevenueKes)}
            {(kpis.sponsorshipRevenueKes || 0) > 0 &&
              ` • Sponsors: ${formatKES(kpis.sponsorshipRevenueKes!)}`}
            {(kpis.resaleRevenueKes || 0) > 0 &&
              ` • Resale: ${formatKES(kpis.resaleRevenueKes!)}`}
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Tickets Sold / Capacity
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.totalSold.toLocaleString()}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              / {kpis.totalCapacity.toLocaleString()}
            </span>
          </div>
          <div className="w-full bg-[var(--bg)] h-2 rounded-full mt-3 overflow-hidden border border-[var(--line)]">
            <div
              className="bg-[var(--a)] h-full rounded-full transition-all"
              style={{ width: `${Math.min(100, capacityPct)}%` }}
            />
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Gate Check-Ins
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.checkedInCount}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              / {kpis.totalTicketsIssued}
            </span>
          </div>
          <div className="text-xs text-emerald-400 mt-1">
            {checkInPct}% admitted •{" "}
            <Link href="/scanner" className="underline">
              Open Scanner
            </Link>
          </div>
        </div>

        <div className="panel !p-5">
          <span className="text-[11px] uppercase tracking-wider text-[var(--mute)]">
            Operations Queue
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold mt-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {kpis.pendingReviewsCount}{" "}
            <span className="text-sm font-normal text-[var(--mute)]">
              events pending
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--mute)] mt-1">
            <span>{kpis.pendingOrdersCount} pending orders</span>
            <button
              type="button"
              onClick={onExpireStale}
              className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[11px]"
            >
              Run Sweep
            </button>
          </div>
        </div>
      </div>

      {/* Production Readiness Checklist */}
      {readiness && (
        <div className="panel !p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Live Launch Readiness
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSendTestEmail}
                disabled={testEmailSending}
                className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
              >
                <Mail className="w-3.5 h-3.5" />
                {testEmailSending ? "Sending…" : "Test Resend Email"}
              </button>
              <button
                type="button"
                onClick={handleTestAi}
                disabled={testAiLoading}
                className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {testAiLoading ? "Testing…" : "Test Gemini AI"}
              </button>
              <button
                type="button"
                onClick={() => onNavigate("events")}
                className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
              >
                Manage Events →
              </button>
            </div>
          </div>
          {testEmailStatus && (
            <div
              className={`mb-3 px-3 py-2 rounded-lg border text-xs ${
                testEmailFailed
                  ? "bg-amber-500/10 border-amber-500/40 text-amber-200"
                  : "bg-[var(--bg)] border-[var(--line)] text-emerald-300"
              }`}
            >
              {testEmailStatus}
            </div>
          )}
          {readiness.emailWarning && !testEmailStatus && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200">
              {readiness.emailWarning}
            </div>
          )}
          {testAiStatus && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs text-sky-300">
              {testAiStatus}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs">
            {[
              {
                label: "Database",
                ok: readiness.database === "ok",
                detail: readiness.database === "ok" ? "Connected" : readiness.database,
              },
              {
                label: "Media Storage",
                ok: readiness.storageBucketReady,
                detail: readiness.storageBucketReady ? "Bucket Ready" : "Check Bucket",
              },
              {
                label: "Published Events",
                ok: readiness.publishedEventsCount > 0,
                detail: `${readiness.publishedEventsCount} Live`,
              },
              {
                label: "M-Pesa Daraja",
                ok: readiness.mpesa.configured && readiness.mpesa.callbackAuthConfigured,
                detail: `${readiness.mpesa.env}${readiness.mpesa.configured ? "" : " (Demo)"}`,
              },
              {
                label: "SMS (AT)",
                ok: readiness.smsConfigured,
                detail: readiness.smsConfigured ? "Live" : "Simulated",
              },
              {
                label: "Email & Cron",
                ok:
                  readiness.emailConfigured &&
                  !readiness.emailWarning &&
                  readiness.cronSecretConfigured,
                detail: readiness.emailWarning
                  ? readiness.emailConfigured
                    ? "Sender Blocked"
                    : !readiness.cronSecretConfigured
                    ? "Simulated / No Cron"
                    : "Email Simulated"
                  : readiness.cronSecretConfigured
                  ? `Live (${(readiness.emailProvider || "email").toUpperCase()})`
                  : "No CRON_SECRET",
              },
              {
                label: "AI Engine",
                ok: true,
                detail: readiness.ai?.externalConfigured
                  ? `${readiness.ai.provider} (${readiness.ai.model})`
                  : "Built-in NLP",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)]"
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="font-semibold text-[var(--ink)]">{item.label}</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      item.ok ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  />
                </div>
                <div className="text-[11px] text-[var(--mute)]">{item.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Operations Brief */}
      <div className="panel !p-5 border-emerald-500/30">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              AI Operations Brief
            </h3>
            {aiBrief && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Score {aiBrief.healthScore}/100
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={fetchAiBrief}
            disabled={aiLoading}
            className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
          >
            {aiLoading ? "Analyzing…" : "↻ Refresh AI Brief"}
          </button>
        </div>

        {!aiBrief ? (
          <p className="text-xs text-[var(--mute)]">
            {aiLoading ? "Analyzing…" : "Click Refresh AI Brief."}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="text-sm font-semibold text-[var(--ink)]">
              {aiBrief.headline}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <div className="text-[10px] font-bold uppercase text-[var(--mute)]">Key Signals</div>
                {aiBrief.highlights.map((h, i) => (
                  <p key={i} className="text-[var(--ink)]">• {h}</p>
                ))}
              </div>
              <div className="space-y-1.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <div className="text-[10px] font-bold uppercase text-[var(--mute)]">Priority Risks &amp; Flags</div>
                {aiBrief.risks.length === 0 ? (
                  <p className="text-emerald-300">No urgent operational risks detected.</p>
                ) : (
                  aiBrief.risks.map((r, i) => (
                    <div key={i} className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`font-bold ${
                            r.severity === "high"
                              ? "text-red-300"
                              : r.severity === "medium"
                              ? "text-amber-300"
                              : "text-sky-300"
                          }`}
                        >
                          [{r.severity.toUpperCase()}] {r.title}:
                        </span>{" "}
                        <span className="text-[var(--mute)]">{r.detail}</span>
                      </div>
                      {r.targetTab && (
                        <button
                          type="button"
                          onClick={() => onNavigate(r.targetTab!)}
                          className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[11px] shrink-0"
                        >
                          Open →
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {aiBrief.submissionFlags.length > 0 && (
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-[var(--mute)]">
                  AI Pending Submission Audit
                </div>
                {aiBrief.submissionFlags.map((sf) => (
                  <div key={sf.eventId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{sf.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        sf.status === "ready"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {sf.status === "ready" ? "Ready" : sf.notes[0]}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {aiBrief.recommendedActions.map((act, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onNavigate(act.tab)}
                  className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  title={act.detail}
                >
                  {act.label} →
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Pending Event Approvals */}
      {pendingReviews.length > 0 && (
        <div className="panel !p-5 border-amber-500/40 bg-amber-950/20">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-amber-200" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Pending Event Submissions ({pendingReviews.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("events")}
              className="kenya-flag-btn !min-h-0 !py-1 !px-3 !text-xs"
            >
              Manage Events →
            </button>
          </div>
          <div className="space-y-3">
            {pendingReviews.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg)]/80 border border-[var(--line)]"
              >
                <div>
                  <div className="font-bold text-sm">{ev.title}</div>
                  <div className="text-xs text-[var(--mute)]">
                    {ev.category} • {ev.venue} •{" "}
                    {ev.submitted_by_email ? `Submitted by ${ev.submitted_by_email}` : "Public submission"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApproveEvent(ev.id)}
                    className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  >
                    ✓ Approve &amp; Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectEvent(ev.id)}
                    className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Event Capacity & Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel !p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Active Event Inventory
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("events")}
              className="kenya-flag-btn !min-h-0 !py-1 !px-3 !text-xs"
            >
              Edit Events →
            </button>
          </div>
          <div className="space-y-4">
            {events.slice(0, 6).map((ev) => {
              const tiers = ev.ticket_tiers || [];
              const cap = tiers.reduce((s, t) => s + t.capacity, 0);
              const sold = tiers.reduce((s, t) => s + t.sold, 0);
              const pct = cap > 0 ? Math.round((sold / cap) * 100) : 0;
              return (
                <div key={ev.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold truncate max-w-[230px]">
                      {ev.title}
                    </span>
                    <span className="text-[var(--mute)]">
                      {sold} / {cap} ({pct}%)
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
            {events.length === 0 && (
              <p className="text-xs text-[var(--mute)]">No events yet.</p>
            )}
          </div>
        </div>

        <div className="panel !p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              Recent Platform Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="kenya-flag-btn !min-h-0 !py-1 !px-3 !text-xs"
            >
              Full Audit Log →
            </button>
          </div>
          <div className="divide-y divide-[var(--line)]/50 max-h-72 overflow-y-auto">
            {recentAudit.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-[var(--a)] font-semibold">
                    {item.action}
                  </span>
                  <div className="text-[11px] text-[var(--mute)] truncate">
                    {item.actor_email || "system"}
                    {item.entity_id ? ` • ${item.entity_id.slice(0, 14)}` : ""}
                  </div>
                </div>
                <span className="text-[10px] text-[var(--mute)] whitespace-nowrap">
                  {new Date(item.created_at).toLocaleString("en-KE", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
            {recentAudit.length === 0 && (
              <p className="text-xs text-[var(--mute)] py-4">No activity yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
