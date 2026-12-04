import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { memorySponsorships } from "@/lib/sponsorships";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from("sponsorship_applications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, applications: data || [] });
  }

  return NextResponse.json({
    success: true,
    applications: memorySponsorships,
  });
}
