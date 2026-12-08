"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import type { IScannerControls } from "@zxing/browser";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";

interface ScannerEvent {
  id: string;
  title: string;
  venue?: string;
}

interface ScanRecord {
  code: string;
  status: "valid" | "already_used" | "invalid";
  timestamp: string;
  message: string;
  tier?: string;
  seatLabel?: string | null;
  scansInfo?: string | null;
  offline?: boolean;
}

function playFeedback(type: "valid" | "invalid" | "already_used") {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "valid") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(659, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } else if (type === "already_used") {
      osc.type = "square";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.2, ctx.currentTime + 0.15);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    }

    if ("vibrate" in navigator) {
      navigator.vibrate(
        type === "valid"
          ? [100]
          : type === "already_used"
          ? [80, 50, 80]
          : [200, 50, 200]
      );
    }
  } catch {
    // ignore
  }
}

function openTicketDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("pulse-tickets", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tickets")) {
        db.createObjectStore("tickets", { keyPath: "code" });
      }
      if (!db.objectStoreNames.contains("pendingScans")) {
        db.createObjectStore("pendingScans", { autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getPendingScanCount(): Promise<number> {
  try {
    const db = await openTicketDB();
    return new Promise((resolve) => {
      const tx = db.transaction("pendingScans", "readonly");
      const req = tx.objectStore("pendingScans").count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

async function getCachedTicketCount(): Promise<number> {
  try {
    const db = await openTicketDB();
    return new Promise((resolve) => {
      const tx = db.transaction("tickets", "readonly");
      const req = tx.objectStore("tickets").count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

function parseScannedInput(raw: string): { code: string; hash?: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const p = JSON.parse(trimmed) as { code?: string; hash?: string };
      if (p.code) {
        return { code: p.code.trim().toUpperCase(), hash: p.hash };
      }
    } catch {
      // fallback
    }
  }
  return { code: trimmed.toUpperCase() };
}

export default function GateScannerPage() {
  const [inputCode, setInputCode] = useState("");
  const [gateName, setGateName] = useState("Main Gate");
  const [events, setEvents] = useState<ScannerEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("all");
  const [cachingOffline, setCachingOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lastScan, setLastScan] = useState<ScanRecord | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [totalScanned, setTotalScanned] = useState(0);
  const [validCount, setValidCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingScans, setPendingScans] = useState(0);
  const [cachedTickets, setCachedTickets] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [syncConflicts, setSyncConflicts] = useState<Array<{ code: string; reason: string }>>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const zxingControlsRef = useRef<IScannerControls | null>(null);
  const lastDecodedRef = useRef<{ raw: string; at: number }>({ raw: "", at: 0 });

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    getPendingScanCount().then(setPendingScans);
    getCachedTicketCount().then(setCachedTickets);

    fetch("/api/scanner/events")
      .then((r) => r.json())
      .then((d) => {
        if (d?.events) {
          setEvents(d.events);
          if (d.events.length === 1) {
            setSelectedEventId(d.events[0].id);
          }
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  useEffect(() => {
    if (!cameraActive) inputRef.current?.focus();
  }, [cameraActive]);

  useEffect(() => {
    const interval = setInterval(() => {
      getPendingScanCount().then(setPendingScans);
      getCachedTicketCount().then(setCachedTickets);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const cacheOfflineManifest = async () => {
    setCachingOffline(true);
    try {
      const res = await fetch(
        `/api/tickets/offline-manifest?eventId=${encodeURIComponent(selectedEventId)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.tickets)) {
        const reg = await navigator.serviceWorker?.ready;
        reg?.active?.postMessage({
          type: "CACHE_TICKETS",
          tickets: data.tickets,
        });
        // Also write directly to IDB in case SW is activating
        const db = await openTicketDB();
        const tx = db.transaction("tickets", "readwrite");
        const store = tx.objectStore("tickets");
        data.tickets.forEach((t: { code: string }) => {
          if (t.code) store.put(t);
        });
        setTimeout(async () => {
          setCachedTickets(await getCachedTicketCount());
        }, 400);
      }
    } finally {
      setCachingOffline(false);
    }
  };

  const flushScans = useCallback(async () => {
    if (!isOnline || syncing) return;
    setSyncing(true);
    try {
      const db = await openTicketDB();
      const queued: Array<{ key: IDBValidKey; val: Record<string, unknown> }> =
        await new Promise((resolve) => {
          const tx = db.transaction("pendingScans", "readonly");
          const store = tx.objectStore("pendingScans");
          const items: Array<{ key: IDBValidKey; val: Record<string, unknown> }> = [];
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              resolve(items);
              return;
            }
            items.push({ key: cursor.key, val: cursor.value as Record<string, unknown> });
            cursor.continue();
          };
          req.onerror = () => resolve([]);
        });

      if (queued.length > 0) {
        const res = await fetch("/api/tickets/offline-sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scans: queued.map((q) => q.val) }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          const delTx = db.transaction("pendingScans", "readwrite");
          const delStore = delTx.objectStore("pendingScans");
          queued.forEach((q) => delStore.delete(q.key));
          if (Array.isArray(data.conflicts) && data.conflicts.length > 0) {
            setSyncConflicts((prev) => [...data.conflicts, ...prev]);
          }
        }
      }
      setPendingScans(await getPendingScanCount());
    } finally {
      setSyncing(false);
    }
  }, [isOnline, syncing]);

  const stopCamera = useCallback(() => {
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore
      }
      zxingControlsRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleVerifyCode = async (rawOverride?: string) => {
    const raw = (rawOverride || inputCode).trim();
    if (!raw) return;

    const { code, hash } = parseScannedInput(raw);
    if (!code) return;

    setLoading(true);
    setInputCode("");

    try {
      const res = await fetch("/api/tickets/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          hash: hash || "gate_scanner_pwa",
          gateName,
          eventId: selectedEventId,
        }),
      });

      const data = await res.json();
      const timeStr = new Date().toLocaleTimeString("en-KE", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      let record: ScanRecord;
      if (res.ok && data.valid) {
        const scansUsed = data.ticket?.scansUsed;
        const maxScans = data.ticket?.maxScans;
        record = {
          code,
          status: "valid",
          timestamp: timeStr,
          message: data.offline
            ? "OFFLINE ADMIT — Will sync when connected"
            : data.message || "VALID ENTRY — ADMISSION GRANTED",
          tier: data.ticket?.tierName || "General Admission",
          seatLabel: data.ticket?.seatLabel || null,
          scansInfo:
            maxScans && maxScans > 1
              ? `Scan ${scansUsed || 1} of ${maxScans}`
              : null,
          offline: data.offline,
        };
        setValidCount((c) => c + 1);
      } else if (data.alreadyUsed) {
        record = {
          code,
          status: "already_used",
          timestamp: timeStr,
          message: `ALREADY USED at ${data.usedAt || "Earlier"}`,
          offline: data.offline,
        };
      } else {
        record = {
          code,
          status: "invalid",
          timestamp: timeStr,
          message: data.reason || "INVALID TICKET CODE",
          offline: data.offline,
        };
      }

      if (soundEnabled) playFeedback(record.status);
      setLastScan(record);
      setHistory((prev) => [record, ...prev.slice(0, 49)]);
      setTotalScanned((c) => c + 1);

      if (data.offline) {
        setPendingScans(await getPendingScanCount());
      }
    } catch {
      const fallbackRecord: ScanRecord = {
        code,
        status: "invalid",
        timestamp: new Date().toLocaleTimeString(),
        message: "Connection error — check internet or synced passes",
        offline: true,
      };
      if (soundEnabled) playFeedback("invalid");
      setLastScan(fallbackRecord);
      setHistory((prev) => [fallbackRecord, ...prev.slice(0, 49)]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const startCamera = useCallback(async () => {
    setCameraError("");
    setCameraActive(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      // Allow React to mount the <video> element before attaching the stream
      await new Promise((r) => setTimeout(r, 50));
      if (!videoRef.current) {
        setCameraActive(false);
        return;
      }

      const controls = await reader.decodeFromConstraints(
        {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current,
        (result) => {
          if (!result) return;
          const rawVal = result.getText().trim();
          const now = Date.now();
          if (
            rawVal &&
            (rawVal !== lastDecodedRef.current.raw ||
              now - lastDecodedRef.current.at > 2000)
          ) {
            lastDecodedRef.current = { raw: rawVal, at: now };
            stopCamera();
            handleVerifyCode(rawVal);
          }
        }
      );
      zxingControlsRef.current = controls;
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission denied. Enable camera access in browser settings or enter the code manually."
          : "Camera unavailable on this device. Enter ticket code manually."
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopCamera]);

  useEffect(() => {
    return () => {
      if (zxingControlsRef.current) {
        try {
          zxingControlsRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <>
      <Navbar />
      <main className="pt-24 sm:pt-28 pb-20 min-h-screen px-4 sm:px-6 max-w-3xl mx-auto bg-[var(--bg)] text-[var(--ink)]">
        <div className="mb-4">
          <BackButton fallbackHref="/dashboard" label="Back" />
        </div>
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--a)] bg-[var(--card)] border border-[var(--line)] px-3 py-1 rounded-full mb-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isOnline ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                }`}
              />
              {isOnline ? "Online" : "Offline Mode"}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold" style={{ fontFamily: "Syne" }}>
              Ticket Scanner Terminal
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="chip !text-[11px] !min-h-0 !py-1.5 !px-3"
            >
              {soundEnabled ? "Sound On" : "Muted"}
            </button>
            <Link href="/dashboard" className="btn ghost text-xs">
              ← Dashboard
            </Link>
          </div>
        </div>

        {/* Event & Offline Pre-cache Bar */}
        <div className="panel !p-4 mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[var(--mute)] mb-1">
              Active Event Cache
            </label>
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="!py-2 !text-xs"
            >
              <option value="all">All Authorized Events</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[var(--mute)] mb-1">
              Gate Name
            </label>
            <input
              value={gateName}
              onChange={(e) => setGateName(e.target.value)}
              className="!py-2 !text-xs"
              placeholder="Main Gate"
            />
          </div>
          <button
            type="button"
            onClick={cacheOfflineManifest}
            disabled={cachingOffline || !isOnline}
            className="btn ghost text-xs !py-2"
          >
            {cachingOffline
              ? "Downloading…"
              : `Sync Event Passes (${cachedTickets})`}
          </button>
        </div>

        {!isOnline && (
          <div className="p-4 rounded-xl mb-6 bg-amber-950/60 border border-amber-500/50 text-amber-200 text-sm">
            <strong>Offline Mode Active</strong> — Verifying against{" "}
            <strong>{cachedTickets}</strong> cached tickets.
            {pendingScans > 0 && ` ${pendingScans} scan(s) pending sync.`}
          </div>
        )}

        {isOnline && pendingScans > 0 && (
          <div className="p-4 rounded-xl mb-6 bg-blue-950/60 border border-blue-500/50 text-blue-200 text-sm flex items-center justify-between">
            <span>
              <strong>{pendingScans}</strong> offline scan(s) waiting to sync.
            </span>
            <button
              type="button"
              onClick={flushScans}
              disabled={syncing}
              className="btn ghost text-xs !py-1.5 !px-3"
            >
              {syncing ? "Syncing…" : "Sync Now"}
            </button>
          </div>
        )}

        {syncConflicts.length > 0 && (
          <div className="p-4 rounded-xl mb-6 bg-red-950/60 border border-red-500/50 text-red-200 text-xs space-y-1">
            <div className="font-bold">
              Offline Sync Conflict Alert ({syncConflicts.length})
            </div>
            {syncConflicts.slice(0, 3).map((c, idx) => (
              <div key={idx}>
                <span className="font-mono font-bold">{c.code}</span>: {c.reason}
              </div>
            ))}
          </div>
        )}

        <div className="panel !p-6 mb-8 border-[var(--line)] shadow-xl">
          {cameraError && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-xs">
              {cameraError}
            </div>
          )}
          {cameraActive && (
            <div className="relative mb-4 rounded-xl overflow-hidden bg-black aspect-[4/3] max-w-sm mx-auto">
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                playsInline
                muted
              />
              <button
                type="button"
                onClick={stopCamera}
                className="absolute top-2 right-2 bg-black/70 text-white px-3 py-1 rounded-full text-xs font-bold"
              >
                ✕ Close Camera
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyCode();
            }}
            className="space-y-4"
          >
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)]">
              Scan QR Code or Enter Ticket Code
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                required
                placeholder="Ticket Code"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                className="flex-1 min-w-0 px-4 py-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-lg font-mono text-[var(--ink)] tracking-wider"
              />
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className="btn ghost !px-3"
                title="Toggle QR Camera"
              >
                📷
              </button>
              <button
                type="submit"
                disabled={loading || !inputCode.trim()}
                className="btn px-4 sm:px-6 text-sm font-bold whitespace-nowrap"
              >
                {loading ? "…" : "Scan"}
              </button>
            </div>
          </form>
        </div>

        {lastScan && (
          <div
            className={`p-5 sm:p-6 rounded-2xl mb-8 border-2 flex items-center justify-between gap-4 ${
              lastScan.status === "valid"
                ? "bg-emerald-950/60 border-emerald-500 text-emerald-200"
                : lastScan.status === "already_used"
                ? "bg-amber-950/60 border-amber-500 text-amber-200"
                : "bg-red-950/60 border-red-500 text-red-200"
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-widest font-mono opacity-80">
                Ticket: {lastScan.code}
              </div>
              <div className="text-lg sm:text-2xl font-black mt-1" style={{ fontFamily: "Syne" }}>
                {lastScan.message}
              </div>
              {lastScan.tier && (
                <div className="text-xs mt-1 font-semibold opacity-90">
                  Admit to: {lastScan.tier}
                  {lastScan.seatLabel ? ` • Seat ${lastScan.seatLabel}` : ""}
                  {lastScan.scansInfo ? ` • ${lastScan.scansInfo}` : ""}
                </div>
              )}
            </div>
            <div className="text-3xl sm:text-4xl flex-shrink-0">
              {lastScan.status === "valid" ? "✓" : "✗"}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-8">
          <div className="panel !p-4 text-center">
            <span className="text-xs text-[var(--mute)] block">Total Scans</span>
            <b className="text-2xl font-bold font-mono">{totalScanned}</b>
          </div>
          <div className="panel !p-4 text-center">
            <span className="text-xs text-[var(--mute)] block">Admitted</span>
            <b className="text-2xl font-bold font-mono text-emerald-400">{validCount}</b>
          </div>
          <div className="panel !p-4 text-center">
            <span className="text-xs text-[var(--mute)] block">Rate</span>
            <b className="text-2xl font-bold font-mono text-[var(--a)]">
              {totalScanned > 0 ? Math.round((validCount / totalScanned) * 100) : 100}%
            </b>
          </div>
          <div className="panel !p-4 text-center">
            <span className="text-xs text-[var(--mute)] block">Cached</span>
            <b className="text-2xl font-bold font-mono text-blue-400">{cachedTickets}</b>
          </div>
        </div>

        <div className="panel !p-5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--mute)] mb-4">
            Recent Gate Log
          </h3>
          {history.length === 0 ? (
            <p className="text-xs text-[var(--mute)] py-4 text-center">
              No tickets scanned in this terminal session yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--line)]/50">
              {history.map((h, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold">{h.code}</span>
                  <span className="text-[var(--mute)] truncate max-w-[200px]">{h.message}</span>
                  <span className="text-[10px] font-mono text-[var(--mute)]">{h.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
