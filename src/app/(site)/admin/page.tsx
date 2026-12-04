import { redirect } from "next/navigation";
import Link from "next/link";
import { getAuthContext } from "@/lib/auth";
import { hasValidAdminGate } from "@/lib/admin-gate";
import AdminShell from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const gateValid = await hasValidAdminGate();
  if (!gateValid) {
    redirect("/admin/access");
  }

  const auth = await getAuthContext();
  if (!auth) {
    redirect("/login?next=/admin");
  }

  if (auth.profile.role !== "admin") {
    return (
      <main className="min-h-screen flex items-center justify-center px-4 bg-[var(--bg)] text-[var(--ink)]">
        <div className="panel p-8 max-w-md text-center space-y-4">
          <h1 className="text-2xl font-extrabold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            Admin Access Required
          </h1>
          <p className="text-sm text-[var(--mute)]">
            Your account ({auth.user.email}) has role{" "}
            <b className="text-[var(--ink)]">{auth.profile.role}</b>. Only
            administrators can access the CMS &amp; Platform Command Center.
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/dashboard" className="btn-primary text-xs">
              Organizer Hub
            </Link>
            <Link href="/" className="btn-secondary text-xs">
              Back Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AdminShell
      userEmail={auth.user.email || ""}
      userName={auth.profile.full_name || "Admin"}
    />
  );
}
