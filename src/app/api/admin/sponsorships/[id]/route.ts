import { NextRequest, NextResponse } from "next/server";
import { requireRole, logAudit } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  SPONSORSHIP_STATUSES,
  memorySponsorships,
  type SponsorshipStatus,
} from "@/lib/sponsorships";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await context.params;
  const body = (await req.json()) as {
    status?: string;
    matched_sponsor?: string;
    admin_notes?: string;
  };

  if (
    body.status &&
    !SPONSORSHIP_STATUSES.includes(body.status as SponsorshipStatus)
  ) {
    return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
  }

  if (supabaseAdmin) {
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status) updates.status = body.status;
    if (body.matched_sponsor !== undefined) {
      updates.matched_sponsor = body.matched_sponsor?.trim() || null;
    }
    if (body.admin_notes !== undefined) {
      updates.admin_notes = body.admin_notes?.trim() || null;
    }

    const { data, error } = await supabaseAdmin
      .from("sponsorship_applications")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Application not found" },
        { status: 404 }
      );
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "sponsorship.reviewed",
      entityType: "sponsorship_application",
      entityId: id,
      metadata: updates,
      req,
    });

    return NextResponse.json({ success: true, application: data });
  }

  const idx = memorySponsorships.findIndex((s) => s.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Application not found" }, { status: 404 });
  }

  if (body.status) memorySponsorships[idx].status = body.status as SponsorshipStatus;
  if (body.matched_sponsor !== undefined) {
    memorySponsorships[idx].matched_sponsor = body.matched_sponsor || null;
  }
  if (body.admin_notes !== undefined) {
    memorySponsorships[idx].admin_notes = body.admin_notes || null;
  }

  return NextResponse.json({
    success: true,
    application: memorySponsorships[idx],
  });
}
