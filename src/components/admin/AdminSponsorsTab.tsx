"use client";

import { useState } from "react";
import { DEFAULT_PARTNERS } from "@/lib/cms";
import { formatKES } from "@/lib/format";
import { SPONSORSHIP_STATUSES, type SponsorshipApplicationRecord } from "@/lib/sponsorships";

export default function AdminSponsorsTab({
  applications,
  onRefresh,
  notify,
}: {
  applications: SponsorshipApplicationRecord[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sponsorPick, setSponsorPick] = useState<Record<string, string>>({});
  const [notesPick, setNotesPick] = useState<Record<string, string>>({});

  const updateStatus = async (app: SponsorshipApplicationRecord, nextStatus: string) => {
    setBusyId(app.id);
    try {
      const res = await fetch(`/api/admin/sponsorships/${app.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          matched_sponsor:
            sponsorPick[app.id] !== undefined
              ? sponsorPick[app.id]
              : app.matched_sponsor || "",
          admin_notes:
            notesPick[app.id] !== undefined
              ? notesPick[app.id]
              : app.admin_notes || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      notify(`Updated sponsorship status for ${app.event_title}.`);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update sponsorship.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2
          className="text-xl font-bold"
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
        >
          Event Sponsorship Applications ({applications.length})
        </h2>
        <p className="text-xs text-[var(--mute)]">
          Review organizer sponsorship pitches and match qualified events with partner brands.
        </p>
      </div>

      {applications.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-[var(--mute)]">
          No sponsorship applications received yet.
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map((app) => (
            <div key={app.id} className="panel !p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      className="text-base font-extrabold"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      {app.event_title}
                    </h3>
                    <span className="chip !min-h-0 !py-0.5 !px-2.5 text-[11px]">
                      {app.category}
                    </span>
                    <span className="chip !min-h-0 !py-0.5 !px-2.5 text-[11px] uppercase">
                      {app.status.replace("_", " ")}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--mute)] mt-1">
                    {app.venue}, {app.county} • Est. {app.expected_attendance.toLocaleString()} guests • Target:{" "}
                    <b className="text-[var(--ink)]">{formatKES(app.target_amount_kes)}</b>
                  </p>
                  <p className="text-xs text-[var(--mute)]">
                    Contact: {app.contact_name} ({app.contact_phone} / {app.contact_email})
                  </p>
                </div>
                {app.deck_url && (
                  <a
                    href={app.deck_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn ghost text-xs !py-1.5 !px-3"
                  >
                    Open Pitch Deck ↗
                  </a>
                )}
              </div>

              <p className="text-sm text-[var(--ink)] bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
                {app.pitch}
              </p>

              {app.preferred_categories.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {app.preferred_categories.map((cat) => (
                    <span key={cat} className="chip !min-h-0 !py-0.5 !px-2.5 text-[11px]">
                      {cat}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--line)]">
                <div>
                  <label className="block text-[11px] text-[var(--mute)] mb-1">
                    Matched Sponsor Brand
                  </label>
                  <select
                    value={sponsorPick[app.id] ?? app.matched_sponsor ?? ""}
                    onChange={(e) =>
                      setSponsorPick({ ...sponsorPick, [app.id]: e.target.value })
                    }
                  >
                    <option value="">Unassigned</option>
                    {DEFAULT_PARTNERS.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({p.category})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] text-[var(--mute)] mb-1">
                    Partnerships Team Notes
                  </label>
                  <input
                    value={notesPick[app.id] ?? app.admin_notes ?? ""}
                    onChange={(e) =>
                      setNotesPick({ ...notesPick, [app.id]: e.target.value })
                    }
                    placeholder="Sponsor package fit, call outcome, or follow-up date"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {SPONSORSHIP_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => updateStatus(app, st)}
                    className={`chip !text-xs ${
                      app.status === st ? "on" : ""
                    }`}
                  >
                    Mark {st.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
