import { NextRequest, NextResponse } from "next/server";
import { requireRole, logAudit } from "@/lib/auth";
import {
  getEmailConfigDiagnostics,
  sendTransactionalEmail,
} from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  let body: { toEmail?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const target =
    (typeof body.toEmail === "string" && body.toEmail.trim()) ||
    guard.auth.user.email ||
    process.env.ADMIN_EMAIL?.trim() ||
    "";

  if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)) {
    return NextResponse.json(
      { error: "Provide a valid recipient email address." },
      { status: 400 }
    );
  }

  const emailDiag = getEmailConfigDiagnostics();
  const providerLabel =
    emailDiag.provider === "resend"
      ? "Resend"
      : emailDiag.provider === "smtp"
      ? "SMTP"
      : "Simulation";

  const fromAddress = emailDiag.fromEmail;

  const result = await sendTransactionalEmail({
    to: target,
    subject: "TicketProm Resend Email Confirmation Test",
    html: `
      <div style="font-family:'DM Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e4e7e5;border-radius:16px;color:#0b0d0c">
        <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#006b3f;margin:0 0 8px">TicketProm Email Verification</p>
        <h2 style="margin:0 0 10px">Transactional Email Delivery Active</h2>
        <p style="font-size:14px;color:#525856;margin:0 0 14px">
          Your TicketProm email confirmation pipeline is live via <strong>${providerLabel}</strong>.
        </p>
        <p style="font-size:13px;color:#525856;margin:0">
          Sender Identity: <code>${fromAddress.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code><br/>
          Triggered By: ${guard.auth.user.email || "Admin"}
        </p>
      </div>
    `,
  });

  const usedProvider =
    result.providerUsed === "smtp"
      ? "SMTP"
      : result.providerUsed === "resend"
      ? "Resend"
      : providerLabel;

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "admin.email_test",
    entityType: "system",
    metadata: {
      toEmail: target,
      provider: usedProvider,
      success: result.success,
      simulated: Boolean(result.simulated),
      messageId: result.messageId || null,
      error: result.error || null,
    },
    req,
  });

  if (!result.success) {
    return NextResponse.json(
      {
        error: result.error || "Email test failed.",
        provider: usedProvider,
        recipient: target,
        emailWarning: emailDiag.warning,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    success: true,
    provider: usedProvider,
    recipient: target,
    messageId: result.messageId || null,
    simulated: Boolean(result.simulated),
    emailWarning: emailDiag.warning,
  });
}
