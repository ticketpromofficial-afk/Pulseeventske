import { redirect } from "next/navigation";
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
  if (!auth || auth.profile.role !== "admin") {
    redirect("/admin/access");
  }

  return (
    <AdminShell
      userEmail={auth.user.email || ""}
      userName={auth.profile.full_name || "Admin"}
    />
  );
}
