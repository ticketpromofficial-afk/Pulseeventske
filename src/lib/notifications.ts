import { Resend } from "resend";
import nodemailer from "nodemailer";
import QRCode from "qrcode";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  buildTicketPassPath,
  encodeQrPayload,
  hashTicket,
} from "@/lib/tickets";

const AT_API_KEY =
  process.env.AFRICASTALKING_API_KEY || process.env.AT_API_KEY || "";
const AT_USERNAME =
  process.env.AFRICASTALKING_USERNAME || process.env.AT_USERNAME || "sandbox";
const AT_SENDER_ID =
  process.env.AFRICASTALKING_SENDER_ID || process.env.AT_SENDER_ID || "TICKETPROM";

export interface TicketNotificationPayload {
  phone: string;
  eventTitle: string;
  tierName: string;
  ticketCode: string;
  receiptNumber: string;
  passUrl?: string;
}

export interface OrderEmailPayload {
  orderId: string;
  toEmail: string;
  buyerName?: string | null;
  eventTitle: string;
  venue: string;
  dateLabel: string;
  receiptNumber: string;
  amountKes: number;
  orderUrl: string;
  streamUrl?: string | null;
  tickets: Array<{
    code: string;
    tierName: string;
    passUrl: string;
    seatLabel?: string | null;
  }>;
}

export interface NotificationResult {
  success: boolean;
  channel: "sms" | "email" | "whatsapp";
  recipient: string;
  messageId?: string;
  simulated?: boolean;
  error?: string;
}

function escapeHtml(text: string): string {
  return String(text || "").replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[c] || c;
  });
}

export function buildOrderEmailHtml(
  payload: OrderEmailPayload,
  options?: { inlineQrCount?: number }
): string {
  const safeTitle = escapeHtml(payload.eventTitle);
  const safeVenue = escapeHtml(payload.venue);
  const safeDate = escapeHtml(payload.dateLabel);
  const safeReceipt = escapeHtml(payload.receiptNumber);
  const safeBuyer = escapeHtml(payload.buyerName || "Guest");
  const safeOrderUrl = escapeHtml(payload.orderUrl);
  const inlineCount = Math.max(0, options?.inlineQrCount || 0);

  const ticketRowsHtml = payload.tickets
    .map(
      (t) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e4e7e5;font-family:monospace;font-weight:700;color:#0b0d0c">${escapeHtml(t.code)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e4e7e5;color:#525856">${escapeHtml(t.tierName)}${t.seatLabel ? ` (${escapeHtml(t.seatLabel)})` : ""}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e4e7e5;text-align:right">
          <a href="${escapeHtml(t.passUrl)}" style="display:inline-block;padding:6px 12px;background:#0b0d0c;color:#ffffff;text-decoration:none;border-radius:999px;font-size:12px;font-weight:600">Open QR Pass</a>
        </td>
      </tr>`
    )
    .join("");

  const inlineQrHtml =
    inlineCount > 0
      ? `<div style="margin:18px 0;padding:16px;border-radius:14px;background:#f7f8f7;border:1px solid #e4e7e5">
           <p style="font-size:12px;font-weight:700;color:#0b0d0c;margin:0 0 10px">Gate Check-In QR ${inlineCount > 1 ? "Passes" : "Pass"}</p>
           <div style="display:flex;flex-wrap:wrap;gap:12px">
             ${payload.tickets
               .slice(0, inlineCount)
               .map(
                 (t, idx) => `
               <div style="display:inline-block;margin:4px 8px 4px 0;padding:10px;background:#ffffff;border:1px solid #e4e7e5;border-radius:12px;text-align:center">
                 <img src="cid:qr-pass-${idx}" alt="QR ${escapeHtml(t.code)}" width="132" height="132" style="display:block;margin:0 auto 6px" />
                 <div style="font-family:monospace;font-size:11px;font-weight:700;color:#0b0d0c">${escapeHtml(t.code)}</div>
                 <div style="font-size:11px;color:#525856">${escapeHtml(t.tierName)}</div>
               </div>`
               )
               .join("")}
           </div>
         </div>`
      : "";

  const streamBlock = payload.streamUrl
    ? `<div style="margin:16px 0;padding:14px;border-radius:12px;background:#f0fdf4;border:1px solid #16a34a">
         <strong style="color:#006b3f">Online Event Link:</strong>
         <div style="margin-top:6px"><a href="${escapeHtml(payload.streamUrl)}" style="color:#0b0d0c;font-weight:600">${escapeHtml(payload.streamUrl)}</a></div>
       </div>`
    : "";

  return `
    <div style="font-family:'DM Sans',Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e7e5;border-radius:16px;overflow:hidden;color:#0b0d0c">
      <div style="height:4px;background:linear-gradient(90deg,#0b0d0c 0% 25%,#c8102e 25% 60%,#006b3f 60% 100%)"></div>
      <div style="padding:24px">
        <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#006b3f;margin:0 0 8px">TicketProm • Confirmed Pass</p>
        <h1 style="font-size:22px;margin:0 0 8px">${safeTitle}</h1>
        <p style="font-size:14px;color:#525856;margin:0 0 18px">Hi ${safeBuyer}, your booking is confirmed for <strong>${safeDate}</strong> at <strong>${safeVenue}</strong>. Total paid: <strong>KES ${Number(payload.amountKes || 0).toLocaleString()}</strong>.</p>
        <p style="font-size:13px;color:#525856;margin:0 0 16px">Receipt: <strong style="font-family:monospace;color:#0b0d0c">${safeReceipt}</strong> • Order ID: <span style="font-family:monospace">${escapeHtml(payload.orderId)}</span></p>
        ${streamBlock}
        ${inlineQrHtml}
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
          <thead>
            <tr style="background:#f7f8f7;text-align:left">
              <th style="padding:8px 12px;border-bottom:1px solid #e4e7e5">Ticket Code</th>
              <th style="padding:8px 12px;border-bottom:1px solid #e4e7e5">Tier</th>
              <th style="padding:8px 12px;border-bottom:1px solid #e4e7e5;text-align:right">Pass</th>
            </tr>
          </thead>
          <tbody>${ticketRowsHtml}</tbody>
        </table>
        <div style="margin-top:20px;text-align:center">
          <a href="${safeOrderUrl}" style="display:inline-block;padding:12px 22px;background:#006b3f;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px">Open Order Hub &amp; Download PDFs</a>
        </div>
      </div>
    </div>
  `;
}

/**
 * Internal shared helper for dispatching an SMS via Africa's Talking or simulating in dev.
 */
async function dispatchRawSMS(
  phone: string,
  message: string
): Promise<NotificationResult> {
  if (AT_API_KEY && AT_USERNAME && AT_USERNAME !== "sandbox") {
    try {
      const endpoint = "https://api.africastalking.com/version1/messaging";
      const body = new URLSearchParams({
        username: AT_USERNAME,
        to: phone,
        message,
        from: AT_SENDER_ID,
      });

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          apiKey: AT_API_KEY,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: body.toString(),
      });

      const data = await res.json();
      const recipientData = data?.SMSMessageData?.Recipients?.[0];

      if (recipientData && recipientData.status === "Success") {
        return {
          success: true,
          channel: "sms",
          recipient: phone,
          messageId: recipientData.messageId,
          simulated: false,
        };
      }
      return {
        success: false,
        channel: "sms",
        recipient: phone,
        error: recipientData?.status || "SMS dispatch failed",
      };
    } catch (err) {
      console.error("Africa's Talking SMS dispatch failed:", err);
      return {
        success: false,
        channel: "sms",
        recipient: phone,
        error: err instanceof Error ? err.message : "SMS dispatch error",
      };
    }
  }

  console.log(`[SMS SIMULATION to ${phone}]:\n${message}`);
  return {
    success: true,
    channel: "sms",
    recipient: phone,
    messageId: `SIM-SMS-${Date.now()}`,
    simulated: true,
  };
}

/**
 * Sends an instant ticket confirmation SMS via Africa's Talking API.
 */
export async function sendTicketSMS(
  payload: TicketNotificationPayload
): Promise<NotificationResult> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/$/, "");
  const passUrl =
    payload.passUrl || `${baseUrl}${buildTicketPassPath(payload.ticketCode)}`;

  const message =
    `TICKETPROM: You're in! 🎟️\n` +
    `Event: ${payload.eventTitle}\n` +
    `Tier: ${payload.tierName}\n` +
    `Ticket Code: ${payload.ticketCode}\n` +
    `M-Pesa Receipt: ${payload.receiptNumber}\n` +
    `Pass: ${passUrl}\n` +
    `Present this code at the gate for check-in.`;

  return dispatchRawSMS(payload.phone, message);
}

/**
 * Sends an urgent FOMO SMS alert to waitlisted buyers when tickets open up.
 */
export async function sendWaitlistAlertSMS(params: {
  phone: string;
  eventTitle: string;
  tierName?: string | null;
  bookingUrl: string;
  availableCount?: number;
}): Promise<NotificationResult> {
  const tierPart = params.tierName ? ` (${params.tierName})` : "";
  const countPart =
    typeof params.availableCount === "number" && params.availableCount > 0
      ? `Only ${params.availableCount} pass${params.availableCount === 1 ? "" : "es"} just opened.`
      : "Passes just opened.";

  const message =
    `TICKETPROM ALERT: ${params.eventTitle}${tierPart} — ${countPart}\n` +
    `Lock yours in now before they sell out again: ${params.bookingUrl}`;

  return dispatchRawSMS(params.phone, message);
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
  contentId?: string;
}

export interface TransactionalEmailOptions {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}

function wrapBrandedEmailShell(params: {
  eyebrow?: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaHtml =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin-top:22px;text-align:center">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:12px 22px;background:#006b3f;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px">${escapeHtml(params.ctaLabel)}</a>
         </div>`
      : "";

  return `
    <div style="font-family:'DM Sans',Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e7e5;border-radius:16px;overflow:hidden;color:#0b0d0c">
      <div style="height:4px;background:linear-gradient(90deg,#0b0d0c 0% 25%,#c8102e 25% 60%,#006b3f 60% 100%)"></div>
      <div style="padding:24px">
        ${
          params.eyebrow
            ? `<p style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#006b3f;margin:0 0 8px">${escapeHtml(params.eyebrow)}</p>`
            : ""
        }
        <h1 style="font-size:21px;margin:0 0 10px">${escapeHtml(params.title)}</h1>
        <div style="font-size:14px;line-height:1.55;color:#3b413f">${params.bodyHtml}</div>
        ${ctaHtml}
        <p style="margin-top:24px;padding-top:14px;border-top:1px solid #e4e7e5;font-size:12px;color:#68706d">
          ${escapeHtml(
            params.footerNote ||
              "Sent by TicketProm Kenya • Need help? Reply directly to this email."
          )}
        </p>
      </div>
    </div>
  `;
}

/**
 * Shared transactional email dispatcher using Resend (preferred), Nodemailer SMTP fallback,
 * or simulation when neither is configured.
 */
export async function sendTransactionalEmail(
  options: TransactionalEmailOptions
): Promise<NotificationResult> {
  const fromEmail =
    process.env.EMAIL_FROM?.trim() || "TicketProm <tickets@ticketprom.co.ke>";
  const replyTo = options.replyTo || process.env.ADMIN_EMAIL?.trim() || undefined;

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const { data, error } = await resend.emails.send({
        from: fromEmail,
        to: options.to,
        subject: options.subject,
        html: options.html,
        ...(replyTo ? { replyTo } : {}),
        ...(options.attachments?.length
          ? {
              attachments: options.attachments.map((att) => ({
                filename: att.filename,
                content: att.content,
                contentType: att.contentType,
                contentId: att.contentId,
              })),
            }
          : {}),
      });
      if (error) {
        return {
          success: false,
          channel: "email",
          recipient: options.to,
          error: error.message,
        };
      }
      return {
        success: true,
        channel: "email",
        recipient: options.to,
        messageId: data?.id,
        simulated: false,
      };
    } catch (err) {
      return {
        success: false,
        channel: "email",
        recipient: options.to,
        error: err instanceof Error ? err.message : "Resend error",
      };
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      const info = await transporter.sendMail({
        from: fromEmail,
        to: options.to,
        subject: options.subject,
        html: options.html,
        ...(replyTo ? { replyTo } : {}),
        ...(options.attachments?.length
          ? {
              attachments: options.attachments.map((att) => ({
                filename: att.filename,
                content: att.content,
                contentType: att.contentType,
                cid: att.contentId,
              })),
            }
          : {}),
      });
      return {
        success: true,
        channel: "email",
        recipient: options.to,
        messageId: info.messageId,
        simulated: false,
      };
    } catch (err) {
      return {
        success: false,
        channel: "email",
        recipient: options.to,
        error: err instanceof Error ? err.message : "SMTP dispatch error",
      };
    }
  }

  console.log(`[EMAIL SIMULATION to ${options.to}] Subject: ${options.subject}`);
  return {
    success: true,
    channel: "email",
    recipient: options.to,
    messageId: `SIM-EMAIL-${Date.now()}`,
    simulated: true,
  };
}

/**
 * Sends a confirmation email via Resend (preferred) or Nodemailer SMTP fallback,
 * embedding inline gate-ready QR PNG passes for up to 3 tickets.
 */
export async function sendOrderConfirmationEmail(
  payload: OrderEmailPayload
): Promise<NotificationResult> {
  const subject = `Your Tickets for ${payload.eventTitle} (${payload.receiptNumber})`;
  const attachments: EmailAttachment[] = [];

  const qrTargets = payload.tickets.slice(0, 3);
  for (let i = 0; i < qrTargets.length; i += 1) {
    const t = qrTargets[i];
    try {
      const qrString = encodeQrPayload(t.code, hashTicket(t.code));
      const pngBuffer = await QRCode.toBuffer(qrString, {
        width: 280,
        margin: 1,
        color: { dark: "#0B0D0C", light: "#FFFFFF" },
      });
      attachments.push({
        filename: `${t.code}.png`,
        content: pngBuffer,
        contentType: "image/png",
        contentId: `qr-pass-${i}`,
      });
    } catch {
      // Non-blocking: fall back to pass links if QR encoding fails
    }
  }

  const html = buildOrderEmailHtml(payload, {
    inlineQrCount: attachments.length,
  });

  return sendTransactionalEmail({
    to: payload.toEmail,
    subject,
    html,
    attachments,
  });
}

/**
 * Sends a confirmation/welcome email when an organizer creates an account.
 */
export async function sendOrganizerWelcomeEmail(params: {
  toEmail: string;
  name: string;
  organizationName: string;
  dashboardUrl: string;
  loginUrl: string;
}): Promise<NotificationResult> {
  const html = wrapBrandedEmailShell({
    eyebrow: "TicketProm Organizers • Email Confirmed",
    title: `Welcome aboard, ${params.name}`,
    bodyHtml: `
      <p>Your organizer workspace for <strong>${escapeHtml(params.organizationName)}</strong> is active and your email (<strong>${escapeHtml(params.toEmail)}</strong>) is linked for submission updates, ticket alerts, and payout notices.</p>
      <p style="margin-top:12px">You can submit new events, manage promo codes, monitor M-Pesa conversion, and assign gate scanners from your Organizer Hub.</p>
    `,
    ctaLabel: "Open Organizer Hub",
    ctaUrl: params.dashboardUrl,
    footerNote: `Sign in anytime at ${params.loginUrl}`,
  });

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: `Organizer Account Ready — ${params.organizationName}`,
    html,
  });
}

/**
 * Notifies an organizer when their submitted event is approved or declined.
 */
export async function sendEventStatusEmail(params: {
  toEmail: string;
  organizerName?: string | null;
  eventTitle: string;
  status: "published" | "cancelled";
  reason?: string | null;
  eventUrl: string;
  dashboardUrl: string;
}): Promise<NotificationResult> {
  const isApproved = params.status === "published";
  const greeting = escapeHtml(params.organizerName || "Organizer");
  const safeTitle = escapeHtml(params.eventTitle);
  const safeReason = params.reason ? escapeHtml(params.reason) : "";

  const html = wrapBrandedEmailShell({
    eyebrow: isApproved ? "Event Approved • Live Now" : "Submission Update",
    title: isApproved
      ? `${params.eventTitle} is now live`
      : `Update on ${params.eventTitle}`,
    bodyHtml: isApproved
      ? `<p>Hi ${greeting},</p><p style="margin-top:10px">Great news — <strong>${safeTitle}</strong> has passed review and is now published for ticket sales on TicketProm.</p>`
      : `<p>Hi ${greeting},</p><p style="margin-top:10px">Your submission for <strong>${safeTitle}</strong> was not approved for publishing.${safeReason ? ` Review note: <strong>${safeReason}</strong>.` : ""}</p>`,
    ctaLabel: isApproved ? "View Live Event Page" : "Edit & Resubmit in Hub",
    ctaUrl: isApproved ? params.eventUrl : params.dashboardUrl,
  });

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: isApproved
      ? `Approved & Live: ${params.eventTitle}`
      : `Event Review Update: ${params.eventTitle}`,
    html,
  });
}

/**
 * Sends a recovery reminder email when an M-Pesa checkout hold expires with a buyer email.
 */
export async function sendAbandonedRecoveryEmail(params: {
  toEmail: string;
  buyerName?: string | null;
  eventTitle: string;
  amountKes: number;
  checkoutUrl: string;
}): Promise<NotificationResult> {
  const safeName = escapeHtml(params.buyerName || "there");
  const safeTitle = escapeHtml(params.eventTitle);
  const html = wrapBrandedEmailShell({
    eyebrow: "Ticket Hold Expired",
    title: `Complete your booking for ${params.eventTitle}`,
    bodyHtml: `
      <p>Hi ${safeName},</p>
      <p style="margin-top:10px">Your 5-minute reservation for <strong>${safeTitle}</strong> (<strong>KES ${Number(params.amountKes || 0).toLocaleString()}</strong>) expired before M-Pesa authorization finished.</p>
      <p style="margin-top:10px">If passes are still available, you can restart checkout in seconds.</p>
    `,
    ctaLabel: "Return to Event Checkout",
    ctaUrl: params.checkoutUrl,
  });

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: `Still interested in ${params.eventTitle}? Complete your booking`,
    html,
  });
}

/**
 * Confirms brand sponsorship submission or settled M-Pesa payment via email.
 */
export async function sendSponsorshipConfirmationEmail(params: {
  toEmail: string;
  companyName: string;
  contactName: string;
  packageTier: string;
  eventTitle?: string | null;
  amountKes: number;
  status: "pending" | "paid";
  receiptNumber?: string | null;
}): Promise<NotificationResult> {
  const isPaid = params.status === "paid";
  const eventNote = params.eventTitle
    ? ` for <strong>${escapeHtml(params.eventTitle)}</strong>`
    : "";
  const html = wrapBrandedEmailShell({
    eyebrow: isPaid ? "Sponsorship Confirmed" : "Sponsorship Application Received",
    title: isPaid
      ? `Sponsorship Confirmed — ${params.companyName}`
      : `Sponsorship Request Received — ${params.companyName}`,
    bodyHtml: `
      <p>Hi ${escapeHtml(params.contactName)},</p>
      <p style="margin-top:10px">We have ${isPaid ? "confirmed M-Pesa settlement for" : "logged"} your <strong>${escapeHtml(params.packageTier.toUpperCase())}</strong> sponsorship package${eventNote} (${`KES ${Number(params.amountKes || 0).toLocaleString()}`}).</p>
      ${
        params.receiptNumber
          ? `<p style="margin-top:10px">M-Pesa Receipt: <strong style="font-family:monospace">${escapeHtml(params.receiptNumber)}</strong></p>`
          : "<p style=\"margin-top:10px\">Once M-Pesa confirms, our partnerships desk will finalize your activation assets and invoice receipt.</p>"
      }
    `,
  });

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: isPaid
      ? `Sponsorship Receipt (${params.receiptNumber || "Confirmed"}) — ${params.companyName}`
      : `Sponsorship Application Received — ${params.companyName}`,
    html,
  });
}

/**
 * Persists a notification dispatch attempt to `notification_logs` for auditing and automatic retry.
 */
export async function recordNotificationLog(entry: {
  orderId: string;
  channel: "sms" | "email";
  recipient: string;
  subject?: string;
  payload: Record<string, unknown>;
  result: NotificationResult;
}): Promise<void> {
  if (!supabaseAdmin) return;
  try {
    await supabaseAdmin.from("notification_logs").insert({
      order_id: entry.orderId,
      channel: entry.channel,
      recipient: entry.recipient,
      subject: entry.subject || null,
      payload: entry.payload,
      status: entry.result.success ? "sent" : "failed",
      attempts: 1,
      last_error: entry.result.error || null,
      provider_message_id: entry.result.messageId || null,
      next_retry_at: entry.result.success
        ? null
        : new Date(Date.now() + 2 * 60_000).toISOString(),
    });
  } catch {
    // Non-blocking if migration 010 not applied yet
  }
}

/**
 * Retries failed SMS and Email deliveries up to 3 attempts.
 */
export async function retryFailedNotifications(): Promise<number> {
  if (!supabaseAdmin) return 0;
  let retried = 0;

  try {
    const { data: failedRows } = await supabaseAdmin
      .from("notification_logs")
      .select("*")
      .eq("status", "failed")
      .lt("attempts", 3)
      .lte("next_retry_at", new Date().toISOString())
      .limit(20);

    for (const row of failedRows || []) {
      const p = (row.payload || {}) as Record<string, unknown>;
      let res: NotificationResult;
      if (row.channel === "email") {
        res = await sendOrderConfirmationEmail(p as unknown as OrderEmailPayload);
      } else {
        res = await sendTicketSMS(p as unknown as TicketNotificationPayload);
      }

      const nextAttempt = Number(row.attempts || 1) + 1;
      await supabaseAdmin
        .from("notification_logs")
        .update({
          status: res.success ? "sent" : "failed",
          attempts: nextAttempt,
          last_error: res.error || null,
          provider_message_id: res.messageId || row.provider_message_id,
          next_retry_at: res.success
            ? null
            : new Date(Date.now() + nextAttempt * 5 * 60_000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);

      if (res.success) retried += 1;
    }
  } catch {
    // ignore if table absent
  }

  return retried;
}

/**
 * Generates WhatsApp click-to-chat URL.
 */
export function getWhatsAppTicketLink(
  payload: TicketNotificationPayload
): string {
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/$/, "");
  const passUrl =
    payload.passUrl || `${baseUrl}${buildTicketPassPath(payload.ticketCode)}`;

  const text =
    `🎟️ *TicketProm Digital Pass*\n\n` +
    `*Event:* ${payload.eventTitle}\n` +
    `*Pass:* ${payload.tierName}\n` +
    `*Code:* \`${payload.ticketCode}\`\n` +
    `*Receipt:* ${payload.receiptNumber}\n\n` +
    `View Digital Pass & Gate QR: ${passUrl}`;

  return `https://wa.me/${payload.phone.replace(/\+/g, "")}?text=${encodeURIComponent(
    text
  )}`;
}
