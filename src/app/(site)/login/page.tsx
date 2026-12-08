"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import PasswordInput from "@/components/ui/PasswordInput";
import { supabase } from "@/lib/supabase/client";
import {
  validateEmail,
  validatePassword,
  validatePersonName,
  validatePhone,
  validateRequiredText,
} from "@/lib/form-validation";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "";
  const initialTab =
    searchParams.get("tab") === "register" ? "register" : "signin";

  const [mode, setMode] = useState<"signin" | "register">(initialTab);
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    setMode(searchParams.get("tab") === "register" ? "register" : "signin");
  }, [searchParams]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError("Authentication service is not configured.");
      return;
    }

    const emailCheck = validateEmail(email, { required: true });
    if (!emailCheck.valid) {
      setError(emailCheck.error || "Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Password is required.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccessMsg("");

    try {
      const { error: signErr } = await supabase.auth.signInWithPassword({
        email: emailCheck.normalized || email.trim(),
        password,
      });

      if (signErr) {
        setError(signErr.message);
        setLoading(false);
        return;
      }

      const meRes = await fetch("/api/auth/me");
      const meData = await meRes.json();
      const role = meData?.profile?.role;

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "";

      if (safeNext) {
        router.push(safeNext);
      } else if (role === "admin") {
        router.push("/admin");
      } else if (role === "gate_staff") {
        router.push("/scanner");
      } else {
        router.push("/dashboard");
      }
      router.refresh();
    } catch {
      setError("Failed to sign in. Please try again.");
      setLoading(false);
    }
  };

  const handleRegisterOrganizer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError("Authentication service is not configured.");
      return;
    }

    const nameCheck = validatePersonName(fullName, { required: true, label: "Full Name" });
    if (!nameCheck.valid) {
      setError(nameCheck.error || "Enter your full name.");
      return;
    }
    const orgCheck = validateRequiredText(organizationName, {
      label: "Brand / Organizer Name",
      minLength: 2,
    });
    if (!orgCheck.valid) {
      setError(orgCheck.error || "Enter your brand or organizer name.");
      return;
    }
    const phoneCheck = validatePhone(phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      setError(phoneCheck.error || "Enter a valid Kenyan mobile number.");
      return;
    }
    const emailCheck = validateEmail(email, { required: true });
    if (!emailCheck.valid || !emailCheck.normalized) {
      setError(emailCheck.error || "Enter a valid email address.");
      return;
    }
    const passCheck = validatePassword(password, { required: true, minLength: 8 });
    if (!passCheck.valid) {
      setError(passCheck.error || "Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccessMsg("");

    try {
      const regRes = await fetch("/api/auth/register-organizer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: nameCheck.normalized || fullName.trim(),
          organizationName: orgCheck.normalized || organizationName.trim(),
          phone: phoneCheck.normalized,
          email: emailCheck.normalized,
          password,
        }),
      });
      const regData = await regRes.json();
      if (!regRes.ok || !regData.success) {
        setError(regData.error || "Could not create organizer account.");
        setLoading(false);
        return;
      }

      const { error: signErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signErr) {
        setSuccessMsg("Organizer account created! Please sign in now.");
        setMode("signin");
        setLoading(false);
        return;
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "";
      router.push(safeNext || "/dashboard");
      router.refresh();
    } catch {
      setError("Failed to create organizer account. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="mb-4">
        <BackButton fallbackHref="/" label="Back to home" />
      </div>
      <div className="panel !p-6 sm:!p-8 shadow-md overflow-hidden relative">
        <div className="kenya-ribbon absolute top-0 left-0 right-0" />
        <div className="mb-5 pt-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--a)] bg-[var(--surface)] border border-[var(--line)] px-3 py-1 rounded-full mb-3">
            TicketProm Organizers
          </span>
          <h1
            className="text-2xl sm:text-3xl font-extrabold"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {mode === "register" ? "Create Organizer Account" : "Sign in to TicketProm"}
          </h1>
          <p className="text-sm text-[var(--mute)] mt-1">
            {mode === "register"
              ? "Publish your events, manage ticket tiers, match with brand sponsors, and track gate check-ins."
              : "Access your Organizer Hub, event listings, or Gate Scanner."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[var(--surface)] border border-[var(--line)] mb-6">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => {
              setMode("signin");
              setError("");
            }}
            className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
              mode === "signin"
                ? "kenya-flag-selected"
                : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => {
              setMode("register");
              setError("");
            }}
            className={`py-2 px-3 rounded-full text-xs font-semibold border-0 cursor-pointer transition-colors ${
              mode === "register"
                ? "kenya-flag-selected"
                : "bg-transparent text-[var(--mute)] hover:text-[var(--ink)]"
            }`}
          >
            Create Account
          </button>
        </div>

        {mode === "signin" ? (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1.5">
                Password
              </label>
              <PasswordInput
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs">
                {error}
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs">
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="kenya-flag-btn w-full justify-center text-sm font-bold"
            >
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterOrganizer} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full Name"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                Brand / Organizer Name
              </label>
              <input
                type="text"
                required
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="Brand or Organizer Name"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">
                Phone
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone"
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="kenya-flag-btn w-full justify-center text-sm font-bold"
            >
              {loading ? "Creating Organizer Account…" : "Create Account & List Events"}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-[var(--line)] flex items-center justify-between text-xs text-[var(--mute)]">
          <Link href="/" className="hover:text-[var(--ink)]">
            ← Back to home
          </Link>
          <span>Organizer &amp; Gate Access</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <main className="pt-28 pb-20 min-h-screen px-4 flex items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
        <Suspense
          fallback={
            <div className="panel p-8 text-sm text-[var(--mute)]">
              Loading organizer portal…
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
