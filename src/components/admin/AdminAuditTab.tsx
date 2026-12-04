"use client";

import { useState, useEffect } from "react";

export interface AuditLogRow {
  id: number;
  actor_email?: string | null;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown>;
  ip_address?: string | null;
  created_at: string;
}

export interface TicketScanRow {
  id: number;
  gate_name: string;
  result: string;
  offline_synced: boolean;
  scanned_at: string;
  events?: { title?: string } | null;
  tickets?: { code?: string } | null;
}

export default function AdminAuditTab({
  auditLogs,
  ticketScans,
}: {
  auditLogs: AuditLogRow[];
  ticketScans: TicketScanRow[];
}) {
  const [view, setView] = useState<"audit" | "scans">("audit");
  const [healthMetrics, setHealthMetrics] = useState<{
    dbStatus: string;
    latencyMs: number;
    failedNotificationsCount: number;
    securityAlertsCount: number;
  } | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/health"), fetch("/api/admin/analytics")])
      .then(async ([hRes, aRes]) => {
        const h = hRes.ok ? await hRes.json() : {};
        const a = aRes.ok ? await aRes.json() : {};
        setHealthMetrics({
          dbStatus: h.database || "ok",
          latencyMs: h.latencyMs || 0,
          failedNotificationsCount: a.health?.failedNotificationsCount || 0,
          securityAlertsCount: a.health?.securityAlertsCount || 0,
        });
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-4">
      {healthMetrics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">DB Health</span>
            <div className="text-lg font-extrabold mt-1 font-mono text-[var(--b)]">
              {healthMetrics.dbStatus.toUpperCase()}
            </div>
            <div className="text-[11px] text-[var(--mute)]">{healthMetrics.latencyMs}ms latency</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Security Alerts</span>
            <div className="text-lg font-extrabold mt-1 font-mono text-[var(--a)]">
              {healthMetrics.securityAlertsCount}
            </div>
            <div className="text-[11px] text-[var(--mute)]">Denied unlocks / conflicts</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Failed Deliveries</span>
            <div className="text-lg font-extrabold mt-1 font-mono">
              {healthMetrics.failedNotificationsCount}
            </div>
            <div className="text-[11px] text-[var(--mute)]">Queued for auto-retry</div>
          </div>
          <div className="panel !p-4">
            <span className="text-[10px] uppercase tracking-wider text-[var(--mute)]">Gate Scans Loaded</span>
            <div className="text-lg font-extrabold mt-1 font-mono">{ticketScans.length}</div>
            <div className="text-[11px] text-[var(--mute)]">Recent check-in events</div>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setView("audit")}
          className={`chip !text-xs !py-1.5 !px-4 ${
            view === "audit" ? "!bg-[var(--a)] !text-black font-bold" : ""
          }`}
        >
          Admin &amp; Payment Audit ({auditLogs.length})
        </button>
        <button
          type="button"
          onClick={() => setView("scans")}
          className={`chip !text-xs !py-1.5 !px-4 ${
            view === "scans" ? "!bg-[var(--a)] !text-black font-bold" : ""
          }`}
        >
          Gate Scan Activity ({ticketScans.length})
        </button>
      </div>

      {view === "audit" ? (
        <div className="panel !p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Target</th>
                <th className="py-2.5 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]/50">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[var(--mute)]">
                    {new Date(l.created_at).toLocaleString("en-KE")}
                  </td>
                  <td className="py-2.5 px-3">{l.actor_email || "system"}</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-[var(--a)]">{l.action}</td>
                  <td className="py-2.5 px-3 font-mono text-[var(--mute)]">
                    {l.entity_type} {l.entity_id ? `• ${l.entity_id.slice(0, 14)}` : ""}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[10px] text-[var(--mute)] max-w-xs truncate">
                    {JSON.stringify(l.metadata || {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {auditLogs.length === 0 && (
            <p className="text-center text-xs text-[var(--mute)] py-6">No audit entries yet.</p>
          )}
        </div>
      ) : (
        <div className="panel !p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                <th className="py-2.5 px-3">Scanned At</th>
                <th className="py-2.5 px-3">Ticket Code</th>
                <th className="py-2.5 px-3">Event</th>
                <th className="py-2.5 px-3">Gate</th>
                <th className="py-2.5 px-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]/50">
              {ticketScans.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[var(--mute)]">
                    {new Date(s.scanned_at).toLocaleString("en-KE")}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-[var(--a)]">
                    {s.tickets?.code || "—"}
                  </td>
                  <td className="py-2.5 px-3">{s.events?.title || "—"}</td>
                  <td className="py-2.5 px-3">
                    {s.gate_name}{" "}
                    {s.offline_synced && (
                      <span className="text-[10px] text-amber-300">(offline sync)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 uppercase font-bold">{s.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ticketScans.length === 0 && (
            <p className="text-center text-xs text-[var(--mute)] py-6">No gate scans yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
