"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, UserPlus, LogIn } from "lucide-react";
import BackButton from "@/components/ui/BackButton";
import BrandLogo from "@/components/ui/BrandLogo";
import PasswordInput from "@/components/ui/PasswordInput";
import { supabase } from "@/lib/supabase/client";

export default function AdminAccessPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [alreadyAdminEmail, setAlreadyAdminEmail] = useState<string | null>(null);

  const [accessKey, setAccessKey] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile?.role === "admin" && d?.user?.email) {
          setAlreadyAdminEmail(d.user.email);
        }
      })
      .catch(() => {});
  }, []);

  const handleUnlockAndSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const unlockRes = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey }),
      });
      const unlockData = await unlockRes.json();
      if (!unlockRes.ok) {
        throw new Error(unlockData.error || "Invalid admin access key.");
      }

      if (!alreadyAdminEmail || email.trim()) {
        if (!supabase) {
          throw new Error("Authentication service is not configured.");
        }
        const { error: signErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signErr) {
          throw new Error(signErr.message);
        }

        const meRes = await fetch("/api/auth/me");
        const meData = await meRes.json();
        if (meData?.profile?.role !== "admin") {
          throw new Error(
            "This account does not have administrator privileges. Use Create Admin Account with the access key."
          );
        }
      }

      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
      setLoading(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const regRes = await fetch("/api/admin/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email: email.trim(),
          password,
          accessKey,
        }),
      });
      const regData = await regRes.json();
      if (!regRes.ok || !regData.success) {
        throw new Error(regData.error || "Could not create admin account.");
      }

      if (supabase) {
        const { error: signErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signErr) {
          setNotice("Admin account created. Sign in below to enter the dashboard.");
          setMode("signin");
          setLoading(false);
          return;
        }
      }

      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create admin account.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <BackButton fallbackHref="/" label="Return to site" />
          <BrandLogo size={26} />
        </div>

        <div className="panel p-6 sm:p-8 shadow-sm relative overflow-hidden">
          <div className="kenya-ribbon absolute top-0 left-0 right-0" />
          <div className="flex items-center gap-3 mb-5 pt-2">
            <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-[var(--a)]" />
            </div>
            <div>
              <h1
                className="text-xl font-extrabold"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                Admin Console Auth
              </h1>
              <p className="text-xs text-[var(--mute)]">
                Enter your Admin Access Key to sign in or register an admin account
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[var(--surface)] border border-[var(--line)] mb-5">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
              className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
                mode === "signin"
                  ? "kenya-flag-selected"
                  : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
                setNotice("");
              }}
              className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
                mode === "register"
                  ? "kenya-flag-selected"
                  : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Admin
            </button>
          </div>

          {mode === "signin" ? (
            <form onSubmit={handleUnlockAndSignIn} className="space-y-4">
              {alreadyAdminEmail && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                  Signed in as <b>{alreadyAdminEmail}</b>. Enter your Access Key below to unlock.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                  Admin Access Key
                </label>
                <PasswordInput
                  required
                  autoComplete="off"
                  placeholder="Enter admin access key"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  className="font-mono text-sm"
                />
              </div>

              {!alreadyAdminEmail && (
                <>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="Email Address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                      Password
                    </label>
                    <PasswordInput
                      required
                      autoComplete="current-password"
                      placeholder="Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !accessKey.trim()}
                className="btn-primary w-full justify-center gap-2 text-sm"
              >
                <ShieldCheck className="w-4 h-4" />
                {loading
                  ? "Verifying…"
                  : alreadyAdminEmail
                  ? "Unlock Admin Dashboard"
                  : "Sign In & Unlock Admin"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCreateAdmin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Email Address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Password
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                  Admin Access Key
                </label>
                <PasswordInput
                  required
                  autoComplete="off"
                  placeholder="Enter admin access key"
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
                className="btn-gradient w-full justify-center gap-2 text-sm"
              >
                <ShieldCheck className="w-4 h-4" />
                {loading ? "Creating Admin Account…" : "Create Admin Account"}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
