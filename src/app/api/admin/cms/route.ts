import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { CMS_KEYS, getSiteCms, type CmsKey } from "@/lib/cms";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  const cms = await getSiteCms();
  return NextResponse.json({ success: true, cms });
}

export async function PUT(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Supabase service role not configured" },
      { status: 500 }
    );
  }

  try {
    const body = await req.json();
    const { key, value, all } = body as {
      key?: CmsKey;
      value?: unknown;
      all?: Record<string, unknown>;
    };

    const updates: { key: CmsKey; value: unknown }[] = [];

    if (all && typeof all === "object") {
      for (const k of CMS_KEYS) {
        if (all[k] !== undefined) {
          updates.push({ key: k, value: all[k] });
        }
      }
    } else if (key && CMS_KEYS.includes(key) && value !== undefined) {
      updates.push({ key, value });
    } else {
      return NextResponse.json(
        { error: "Provide valid CMS key + value or all object" },
        { status: 400 }
      );
    }

    for (const item of updates) {
      const { error } = await supabaseAdmin.from("site_settings").upsert({
        key: item.key,
        value: item.value,
        updated_by: guard.auth.user.id,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "cms.updated",
      entityType: "site_settings",
      entityId: updates.map((u) => u.key).join(","),
      metadata: { keys: updates.map((u) => u.key) },
      req,
    });

    const cms = await getSiteCms();
    return NextResponse.json({ success: true, cms });
  } catch (error) {
    console.error("PUT /api/admin/cms error:", error);
    return NextResponse.json(
      { error: "Failed to save CMS settings" },
      { status: 500 }
    );
  }
}
