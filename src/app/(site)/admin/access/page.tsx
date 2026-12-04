"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import BackButton from "@/components/ui/BackButton";

export default function AdminAccessPage() {
  const router = useRouter();
  const [accessKey, setAccessKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Invalid admin access key.");
      }
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unlock failed.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <BackButton fallbackHref="/" label="Return to site" />

        <div className="panel p-6 sm:p-8 shadow-sm">
          <div className="kenya-ribbon rounded-full mb-6" />
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center">
              <KeyRound className="w-5 h-5 text-[var(--a)]" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                Restricted Admin Gate
              </h1>
              <p className="text-xs text-[var(--mute)]">
                Enter your environment ADMIN_ACCESS_KEY to proceed
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                Access Key
              </label>
              <input
                type="password"
                required
                autoComplete="off"
                placeholder="64-character secret key"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                className="font-mono text-sm"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !accessKey.trim()}
              className="btn-primary w-full justify-center gap-2 text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? "Verifying…" : "Unlock Admin Portal"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
