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
  providerUsed?: "resend" | "smtp" | "simulation";
  error?: string;
}

const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "aol.com",
]);

export interface EmailConfigDiagnostics {
  configured: boolean;
  provider: "resend" | "smtp" | "none";
  fromEmail: string;
  senderDomain: string;
  isFreeWebmailSender: boolean;
  smtpConfigured: boolean;
  warning: string | null;
}

function extractEmailDomain(fromValue: string): string {
  const angleMatch = fromValue.match(/<([^>]+)>/);
  const rawAddress = (angleMatch ? angleMatch[1] : fromValue).trim();
  const atIdx = rawAddress.lastIndexOf("@");
  if (atIdx === -1) return "";
  return rawAddress.slice(atIdx + 1).trim().toLowerCase();
}

function normalizeFromEmail(
  value: string | undefined,
  fallback: string
): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;

  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  const normalized =
    (first === '"' && last === '"') || (first === "'" && last === "'")
      ? trimmed.slice(1, -1).trim()
      : trimmed;
  return normalized || fallback;
}

export function getEmailConfigDiagnostics(): EmailConfigDiagnostics {
  const configuredFrom =
    process.env.EMAIL_FROM?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim();
  const fromEmail = normalizeFromEmail(
    configuredFrom,
    "TicketProm <tickets@ticketprom.co.ke>"
  );
  const senderDomain = extractEmailDomain(fromEmail);
  const isFreeWebmailSender = FREE_WEBMAIL_DOMAINS.has(senderDomain);
  const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );

  const provider: "resend" | "smtp" | "none" = resendConfigured
    ? isFreeWebmailSender && smtpConfigured
      ? "smtp"
      : "resend"
    : smtpConfigured
    ? "smtp"
    : "none";

  let warning: string | null = null;
  if (resendConfigured && isFreeWebmailSender && !smtpConfigured) {
    warning = `Resend blocks unverified free domains like @${senderDomain}. Verify a custom domain on resend.com/domains, use TicketProm <onboarding@resend.dev> for owner self-tests, or configure SMTP_HOST/SMTP_USER/SMTP_PASS fallback.`;
  } else if (!resendConfigured && !smtpConfigured) {
    warning = "No live email provider configured (emails are currently simulated).";
  }

  return {
    configured: resendConfigured || smtpConfigured,
    provider,
    fromEmail,
    senderDomain,
    isFreeWebmailSender,
    smtpConfigured,
    warning,
  };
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

async function dispatchViaSmtp(params: {
  fromEmail: string;
  replyTo?: string;
  options: TransactionalEmailOptions;
}): Promise<NotificationResult> {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (!smtpHost || !smtpUser || !smtpPass) {
    return {
      success: false,
      channel: "email",
      recipient: params.options.to,
      error: "SMTP credentials not configured.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });
    const info = await transporter.sendMail({
      from: params.fromEmail,
      to: params.options.to,
      subject: params.options.subject,
      html: params.options.html,
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
      ...(params.options.attachments?.length
        ? {
            attachments: params.options.attachments.map((att) => ({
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
      recipient: params.options.to,
      messageId: info.messageId,
      simulated: false,
      providerUsed: "smtp",
    };
  } catch (err) {
    return {
      success: false,
      channel: "email",
      recipient: params.options.to,
      error: err instanceof Error ? err.message : "SMTP dispatch error",
    };
  }
}

/**
 * Shared transactional email dispatcher using Resend (preferred), Nodemailer SMTP fallback
 * (automatically used if Resend is configured with an unverified free webmail sender or fails),
 * or simulation when neither is configured.
 */
export async function sendTransactionalEmail(
  options: TransactionalEmailOptions
): Promise<NotificationResult> {
  const diag = getEmailConfigDiagnostics();
  const fromEmail = diag.fromEmail;
  const replyTo = options.replyTo || process.env.ADMIN_EMAIL?.trim() || undefined;

  // Resend rejects unverified free webmail domains like @gmail.com.
  // Prefer SMTP immediately when such a sender is configured alongside SMTP credentials.
  if (diag.isFreeWebmailSender && diag.smtpConfigured) {
    return dispatchViaSmtp({ fromEmail, replyTo, options });
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    let resendErrorMsg: string | null = null;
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
      if (!error) {
        return {
          success: true,
          channel: "email",
          recipient: options.to,
          messageId: data?.id,
          simulated: false,
          providerUsed: "resend",
        };
      }
      resendErrorMsg = error.message;
    } catch (err) {
      resendErrorMsg = err instanceof Error ? err.message : "Resend error";
    }

    if (diag.smtpConfigured) {
      const smtpFallback = await dispatchViaSmtp({ fromEmail, replyTo, options });
      if (smtpFallback.success) {
        return smtpFallback;
      }
      return {
        success: false,
        channel: "email",
        recipient: options.to,
        error: `Resend failed (${resendErrorMsg}); SMTP fallback failed (${smtpFallback.error})`,
      };
    }

    const domainRejected =
      diag.isFreeWebmailSender ||
      /domain is not verified/i.test(resendErrorMsg || "");
    return {
      success: false,
      channel: "email",
      recipient: options.to,
      error: domainRejected
        ? `${resendErrorMsg} — Hint: Resend cannot send from @${
            diag.senderDomain || "gmail.com"
          }. Verify a custom domain on resend.com/domains, switch EMAIL_FROM to TicketProm <onboarding@resend.dev> for owner self-tests, or add SMTP_HOST/SMTP_USER/SMTP_PASS.`
        : resendErrorMsg || "Resend error",
    };
  }

  if (diag.smtpConfigured) {
    return dispatchViaSmtp({ fromEmail, replyTo, options });
  }

  console.log(`[EMAIL SIMULATION to ${options.to}] Subject: ${options.subject}`);
  return {
    success: true,
    channel: "email",
    recipient: options.to,
    messageId: `SIM-EMAIL-${Date.now()}`,
    simulated: true,
    providerUsed: "simulation",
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

/**
 * Dispatches an SMS gift reveal notification to the gift recipient.
 */
export async function sendGiftPassSMS(params: {
  phone: string;
  recipientName?: string | null;
  giftedByName?: string | null;
  eventTitle: string;
  tierName: string;
  ticketCode: string;
  giftMessage?: string | null;
  passUrl: string;
}): Promise<NotificationResult> {
  const fromLabel = params.giftedByName?.trim() || "A friend";
  const hiName = params.recipientName?.trim() ? `Hi ${params.recipientName.trim()}, ` : "";
  const notePart = params.giftMessage?.trim()
    ? `\nMessage: "${params.giftMessage.trim().slice(0, 140)}"\n`
    : "\n";
  const msg =
    `🎁 TICKETPROM GIFT! ${hiName}${fromLabel} gifted you a ${params.tierName} pass for ${params.eventTitle}!` +
    `${notePart}Code: ${params.ticketCode}\nOpen Pass: ${params.passUrl}`;
  return dispatchRawSMS(params.phone, msg);
}

/**
 * Sends a branded Gift Pass Reveal email with embedded QR PNG pass.
 */
export async function sendGiftPassEmail(params: {
  toEmail: string;
  recipientName?: string | null;
  giftedByName?: string | null;
  eventTitle: string;
  venue: string;
  dateLabel: string;
  tierName: string;
  ticketCode: string;
  giftMessage?: string | null;
  passUrl: string;
}): Promise<NotificationResult> {
  const fromLabel = params.giftedByName?.trim() || "Someone special";
  const greeting = params.recipientName?.trim()
    ? `Hi ${escapeHtml(params.recipientName.trim())},`
    : "Hi there,";
  const messageHtml = params.giftMessage?.trim()
    ? `<blockquote style="margin:12px 0;padding:12px 14px;background:#f7f8f7;border-left:4px solid #006b3f;border-radius:8px;font-style:italic;color:#0b0d0c">“${escapeHtml(
        params.giftMessage.trim()
      )}”</blockquote>`
    : "";

  const attachments: EmailAttachment[] = [];
  let qrImgHtml = "";
  try {
    const qrString = encodeQrPayload(params.ticketCode, hashTicket(params.ticketCode));
    const pngBuffer = await QRCode.toBuffer(qrString, {
      width: 280,
      margin: 1,
      color: { dark: "#0b0d0c", light: "#ffffff" },
    });
    attachments.push({
      filename: `${params.ticketCode}.png`,
      content: pngBuffer,
      contentType: "image/png",
      contentId: "qr-gift-pass",
    });
    qrImgHtml = `<div style="margin:16px 0;text-align:center">
      <img src="cid:qr-gift-pass" alt="Gift Pass QR" width="176" height="176" style="border-radius:10px;border:1px solid #e4e7e5;background:#ffffff;padding:8px" />
    </div>`;
  } catch {
    // Non-blocking
  }

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: `🎁 ${fromLabel} sent you a ticket to ${params.eventTitle}`,
    attachments: attachments.length > 0 ? attachments : undefined,
    html: wrapBrandedEmailShell({
      eyebrow: "TicketProm Gift Pass",
      title: `You’ve Got Tickets to ${params.eventTitle}!`,
      bodyHtml: `
        <p>${greeting} <strong>${escapeHtml(fromLabel)}</strong> sent you a <strong>${escapeHtml(
        params.tierName
      )}</strong> gift pass.</p>
        ${messageHtml}
        <div style="background:#f7f8f7;border:1px solid #e4e7e5;border-radius:12px;padding:12px;margin:14px 0;font-size:13px">
          <div><strong>Event:</strong> ${escapeHtml(params.eventTitle)}</div>
          <div><strong>Venue:</strong> ${escapeHtml(params.venue)}</div>
          <div><strong>Date:</strong> ${escapeHtml(params.dateLabel)}</div>
          <div><strong>Pass Code:</strong> <code style="font-weight:700">${escapeHtml(
            params.ticketCode
          )}</code></div>
        </div>
        ${qrImgHtml}
      `,
      ctaLabel: "Open Gift QR Pass",
      ctaUrl: params.passUrl,
    }),
  });
}

/**
 * Sends ticket resale submission, approval/payout, or rejection updates via email.
 */
export async function sendResaleStatusEmail(params: {
  toEmail: string;
  sellerName?: string | null;
  eventTitle: string;
  askingPriceKes: number;
  sellerNetKes: number;
  status: "submitted" | "approved_buyback" | "published" | "paid" | "rejected";
  payoutReference?: string | null;
  notes?: string | null;
}): Promise<NotificationResult> {
  const statusMap = {
    submitted: {
      subject: `Resale Submission Received — ${params.eventTitle}`,
      title: "Ticket Resale Submission Received",
      body: `We received your ticket listing for <strong>${escapeHtml(
        params.eventTitle
      )}</strong> at <strong>KES ${params.askingPriceKes.toLocaleString()}</strong>. Expected net M-Pesa payout after the 5% seller fee: <strong>KES ${params.sellerNetKes.toLocaleString()}</strong>.`,
    },
    approved_buyback: {
      subject: `Buyback Approved — ${params.eventTitle}`,
      title: "Ticket Buyback Approved",
      body: `TicketProm has approved your ticket buyback for <strong>${escapeHtml(
        params.eventTitle
      )}</strong>. Your net M-Pesa payout of <strong>KES ${params.sellerNetKes.toLocaleString()}</strong> is queued for disbursement.`,
    },
    published: {
      subject: `Verified & Listed — ${params.eventTitle}`,
      title: "Your Pass Is Live on TicketProm Verified Resale",
      body: `Your ticket for <strong>${escapeHtml(
        params.eventTitle
      )}</strong> is verified and live at <strong>KES ${params.askingPriceKes.toLocaleString()}</strong>. Once sold, <strong>KES ${params.sellerNetKes.toLocaleString()}</strong> is sent to your M-Pesa number.`,
    },
    paid: {
      subject: `M-Pesa Payout Sent — ${params.eventTitle}`,
      title: "Resale M-Pesa Payout Sent",
      body: `We disbursed <strong>KES ${params.sellerNetKes.toLocaleString()}</strong> to your M-Pesa number for <strong>${escapeHtml(
        params.eventTitle
      )}</strong>.${
        params.payoutReference
          ? ` Reference: <code>${escapeHtml(params.payoutReference)}</code>.`
          : ""
      }`,
    },
    rejected: {
      subject: `Resale Submission Update — ${params.eventTitle}`,
      title: "Ticket Resale Submission Declined",
      body: `Your submission for <strong>${escapeHtml(
        params.eventTitle
      )}</strong> could not be approved.${
        params.notes ? ` Reason: ${escapeHtml(params.notes)}` : ""
      }`,
    },
  }[params.status];

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: statusMap.subject,
    html: wrapBrandedEmailShell({
      eyebrow: "TicketProm Resale Desk",
      title: statusMap.title,
      bodyHtml: `<p>${
        params.sellerName?.trim()
          ? `Hi ${escapeHtml(params.sellerName.trim())}, `
          : ""
      }${statusMap.body}</p>`,
    }),
  });
}
