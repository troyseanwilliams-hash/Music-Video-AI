import { Resend } from "resend";
import twilio from "twilio";
import { logger } from "./logger.js";
import { adminEmailHtml, ctaButton, detailRow, detailTable, emailShell, escapeHtml, unsubscribeUrl, unsubscribeHeaders } from "./emailTemplates.js";
import { giftCredits, giftLabel, type GiftMeta } from "./giftPlans.js";
import { WELCOME_CREDITS, WELCOME_OFFER_COPY } from "./welcomeOffer.js";

function getSmsClient(): ReturnType<typeof twilio> | null {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN) return twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
  return null;
}

function getResend(): Resend | null {
  return process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
}

interface JobInfo {
  id: string;
  prompt: string | null;
  style: string | null;
  requestedDuration: string | null;
  userEmail?: string | null;
}

export function notifyJobPendingApproval(job: JobInfo): void {
  const durationLabel =
    job.requestedDuration === "full"
      ? "Full track"
      : job.requestedDuration
        ? `${job.requestedDuration}s`
        : "—";

  const adminEmail = process.env.ADMIN_EMAIL;
  const resend = getResend();
  if (resend && adminEmail) {
    resend.emails
      .send({
        from: "AIBeatSync <notifications@aibeatsync.com>",
        to: adminEmail,
        subject: `New job awaiting approval — ${job.id.slice(0, 8)}`,
        html: adminEmailHtml({
          heading: "New job awaiting approval",
          rows:
            detailRow("Job ID", escapeHtml(job.id), { mono: true }) +
            detailRow("User", escapeHtml(job.userEmail ?? "unknown")) +
            detailRow("Style", escapeHtml(job.style ?? "—")) +
            detailRow("Duration", escapeHtml(durationLabel)) +
            detailRow("Prompt", escapeHtml(job.prompt ?? "—")),
          ctaHref: "https://aibeatsync.com/admin",
          ctaLabel: "Review in Admin Panel →",
        }),
      })
      .then(() => logger.info({ jobId: job.id }, "Approval email sent"))
      .catch((err: unknown) => logger.error({ err, jobId: job.id }, "Failed to send approval email"));
  }

  const sms = getSmsClient();
  const fromNumber = process.env.TWILIO_FROM_NUMBER;
  const adminPhone = process.env.ADMIN_PHONE;
  if (sms && fromNumber && adminPhone) {
    const body =
      `AIBeatSync: New job needs approval\n` +
      `ID: ${job.id.slice(0, 8)}\n` +
      `User: ${job.userEmail ?? "unknown"}\n` +
      `Style: ${job.style ?? "—"} · ${durationLabel}\n` +
      `https://aibeatsync.com/admin`;
    sms.messages
      .create({ body, from: fromNumber, to: adminPhone })
      .then(() => logger.info({ jobId: job.id }, "Approval SMS sent"))
      .catch((err: unknown) => logger.error({ err, jobId: job.id }, "Failed to send approval SMS"));
  }
}

interface SupportTicketInfo {
  id: string;
  subject: string;
  message: string;
  category: string;
  userEmail?: string | null;
}

export function notifyNewSupportTicket(ticket: SupportTicketInfo): void {
  const adminEmail = process.env.ADMIN_EMAIL;
  const resend = getResend();
  if (resend && adminEmail) {
    resend.emails
      .send({
        from: "AIBeatSync <notifications@aibeatsync.com>",
        to: adminEmail,
        subject: `[Support] ${ticket.subject}`,
        html: adminEmailHtml({
          heading: "New support ticket",
          rows:
            detailRow("From", escapeHtml(ticket.userEmail ?? "unknown")) +
            detailRow("Category", escapeHtml(ticket.category)) +
            detailRow("Subject", escapeHtml(ticket.subject), { strong: true }) +
            detailRow("Message", `<span style="white-space:pre-wrap">${escapeHtml(ticket.message)}</span>`),
          ctaHref: "https://aibeatsync.com/admin",
          ctaLabel: "View in Admin Panel →",
        }),
      })
      .then(() => logger.info({ ticketId: ticket.id }, "Support ticket email sent"))
      .catch((err: unknown) => logger.error({ err, ticketId: ticket.id }, "Failed to send support ticket email"));
  }

  const sms = getSmsClient();
  const fromNumber = process.env.TWILIO_FROM_NUMBER;
  const adminPhone = process.env.ADMIN_PHONE;
  if (sms && fromNumber && adminPhone) {
    const body =
      `AIBeatSync: New support ticket\n` +
      `From: ${ticket.userEmail ?? "unknown"}\n` +
      `[${ticket.category}] ${ticket.subject}\n` +
      `https://aibeatsync.com/admin`;
    sms.messages
      .create({ body, from: fromNumber, to: adminPhone })
      .then(() => logger.info({ ticketId: ticket.id }, "Support ticket SMS sent"))
      .catch((err: unknown) => logger.error({ err, ticketId: ticket.id }, "Failed to send support ticket SMS"));
  }
}

export interface PartnerApplication {
  name: string;
  email: string;
  channelUrl: string;
  subscribers: string;
  niche: string;
  message: string;
}

/** Emails a YouTube Partner application to the admin. Resolves false if not sent. */
export async function notifyPartnerApplication(app: PartnerApplication): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  const resend = getResend();
  if (!resend || !adminEmail) return false;
  try {
    const result = await resend.emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: adminEmail,
      replyTo: app.email,
      subject: `[Partner application] ${app.name} · ${app.channelUrl}`.slice(0, 200),
      html: adminEmailHtml({
        heading: "New YouTube Partner application",
        rows:
          detailRow("Name", escapeHtml(app.name), { strong: true }) +
          detailRow("Email", escapeHtml(app.email)) +
          detailRow("Channel", escapeHtml(app.channelUrl)) +
          detailRow("Subscribers", escapeHtml(app.subscribers || "not given")) +
          detailRow("Content", escapeHtml(app.niche || "not given")) +
          detailRow("Message", `<span style="white-space:pre-wrap">${escapeHtml(app.message || "")}</span>`),
        ctaHref: app.channelUrl,
        ctaLabel: "Open their channel →",
      }),
    });
    if ((result as { error?: unknown }).error) throw (result as { error?: unknown }).error;
    return true;
  } catch (err) {
    logger.error({ err }, "Failed to send partner application email");
    return false;
  }
}

// Notify admin(s) when a new user signs up. Sent to NOTIFY_EMAIL if set,
// otherwise ADMIN_EMAIL. Signup alerts are email-only; never send signup SMS.
// Never throws — best-effort.
export function notifyNewUser(user: { id: string; email?: string | null; name?: string | null }): void {
  const adminEmail = process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
  const resend = getResend();
  if (resend && adminEmail) {
    resend.emails
      .send({
        from: "AIBeatSync <notifications@aibeatsync.com>",
        to: adminEmail,
        subject: `🎉 New signup — ${user.email ?? user.id.slice(0, 8)}`,
        html: adminEmailHtml({
          heading: "New user signed up 🎉",
          rows:
            detailRow("Email", escapeHtml(user.email ?? "—"), { strong: true }) +
            (user.name ? detailRow("Name", escapeHtml(user.name)) : "") +
            detailRow("User ID", escapeHtml(user.id), { mono: true }) +
            detailRow("When", new Date().toLocaleString()),
        }),
      })
      .then(() => logger.info({ userId: user.id }, "New-user email sent"))
      .catch((err: unknown) => logger.error({ err, userId: user.id }, "Failed to send new-user email"));
  }

}

export async function sendMediaRetentionNotice(user: {
  id: string;
  email: string | null;
  deleteAt: Date;
}): Promise<boolean> {
  const resend = getResend();
  if (!resend || !user.email) return false;
  const deleteDate = user.deleteAt.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const appUrl = (process.env.APP_URL || "https://aibeatsync.com").replace(/\/+$/, "");
  const result = await resend.emails.send({
    from: "AIBeatSync <notifications@aibeatsync.com>",
    to: user.email,
    subject: "Download your AIBeatSync files before they expire",
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:32px;color:#222"><h1>Your files are scheduled for deletion</h1><p>Your membership or free trial has ended. Your stored videos, images, and audio are scheduled for permanent deletion on <strong>${deleteDate} (UTC)</strong>.</p><p>Download any files you want to keep before then. After deletion, files cannot be restored.</p><p><a href="${appUrl}/gallery" style="display:inline-block;background:#7138ef;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Download videos and images</a></p><p><a href="${appUrl}/soundtracks" style="color:#7138ef">Download audio</a></p><p>Questions? Reply to this email or contact support.</p></div>`,
  });
  if (result.error) {
    logger.error({ err: result.error, userId: user.id }, "Failed to send media retention notice");
    return false;
  }
  return true;
}

// Welcome email to the new user themselves — features highlight plus a light
// AIPodSync (sister product) mention. Best-effort, never blocks signup.
export function sendWelcomeEmail(user: { id: string; email?: string | null; name?: string | null }): void {
  const resend = getResend();
  if (!resend || !user.email) return;
  const firstName = escapeHtml((user.name ?? "").trim().split(/\s+/)[0] || "") || null;
  const appUrl = process.env.APP_URL ?? "https://aibeatsync.com";
  let unsub: string;
  let unsubHeaders: Record<string, string> | undefined;
  try {
    unsub = unsubscribeUrl(appUrl, user.id);
    unsubHeaders = unsubscribeHeaders(unsub);
  } catch {
    unsub = `${appUrl}/dashboard`; // SESSION_SECRET missing — degrade gracefully, never block signup
  }
  const feature = (title: string, desc: string) => `
    <tr>
      <td style="padding:10px 0;vertical-align:top;width:8px">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#a855f7;margin-top:6px"></span>
      </td>
      <td style="padding:10px 0 10px 12px">
        <span style="font-weight:600;color:#111">${title}</span>
        <span style="color:#555"> — ${desc}</span>
      </td>
    </tr>`;
  resend.emails
    .send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: user.email,
      subject: `Welcome to AIBeatSync 🎬 — ${WELCOME_CREDITS} credits to get started`,
      ...(unsubHeaders ? { headers: unsubHeaders } : {}),
      html: `
        <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;padding:32px 24px;color:#111">
          <div style="text-align:center;margin-bottom:24px">
            <span style="display:inline-block;background:linear-gradient(90deg,#7c3aed,#2563eb);color:#fff;font-weight:700;font-size:20px;padding:10px 22px;border-radius:12px">AIBeatSync</span>
          </div>
          <h1 style="font-size:22px;margin:0 0 12px">Welcome${firstName ? `, ${firstName}` : ""}! 👋</h1>
          <p style="font-size:15px;line-height:1.6;color:#333;margin:0 0 20px">
            You're in. ${WELCOME_OFFER_COPY} Use them to make AI images, music and video.
            Your credits don't expire; other included Editor features remain available during your introductory access window.
          </p>
          <p style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#888;margin:0 0 4px">What you can do</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.5">
            ${feature("Generate", "describe a vibe, pick a style, upload or create a song — get a beat-synced music video.")}
            ${feature("Lyric Sync", "karaoke-style captions synced word-by-word to the vocal, burned right onto your video.")}
            ${feature("Remix Lab & Prompt Studio", "reimagine finished videos and let AI polish your prompts and lyrics.")}
            ${feature("Release Kit", "one click turns a finished video into TikTok/Shorts teasers, a Spotify Canvas loop, and more.")}
          </table>
          <div style="text-align:center;margin:28px 0">
            <a href="${appUrl}/generate" style="display:inline-block;background:linear-gradient(90deg,#7c3aed,#2563eb);color:#fff;font-weight:600;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px">Create your first video</a>
          </div>
          <p style="font-size:13px;line-height:1.6;color:#666;border-top:1px solid #eee;padding-top:16px;margin:0 0 8px">
            P.S. — AIBeatSync has a sister studio: <a href="https://aipodsync.com" style="color:#7c3aed;text-decoration:none;font-weight:600">AIPodSync</a>,
            which turns a written script into a professional, narrated podcast. Same idea, different craft.
          </p>
          <p style="font-size:12px;color:#999;margin:16px 0 0">
            Questions? Just reply to this email. — The AIBeatSync team ·
            <a href="${unsub}" style="color:#7c3aed;text-decoration:none">Unsubscribe from notifications</a>
          </p>
        </div>
      `,
    })
    .then(() => logger.info({ userId: user.id }, "Welcome email sent"))
    .catch((err: unknown) => logger.error({ err, userId: user.id }, "Failed to send welcome email"));
}

// Notify admin(s) when money is spent (subscription payment or credit top-up).
export function notifyPayment(p: {
  email?: string | null;
  kind: "subscription" | "topup" | "gift";
  amountUsd?: number | null;
  detail?: string | null;
}): void {
  const adminEmail = process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
  const amount = p.amountUsd != null ? `$${p.amountUsd.toFixed(2)}` : "—";
  const kindLabel = p.kind === "subscription" ? "Subscription payment" : p.kind === "gift" ? "Gift plan" : "Credit top-up";
  const resend = getResend();
  if (resend && adminEmail) {
    resend.emails
      .send({
        from: "AIBeatSync <notifications@aibeatsync.com>",
        to: adminEmail,
        subject: `💰 ${amount} — ${kindLabel} from ${p.email ?? "a customer"}`,
        html: adminEmailHtml({
          heading: `${kindLabel} received 💰`,
          rows:
            detailRow("Amount", `<span style="font-weight:700;font-size:18px">${escapeHtml(amount)}</span>`) +
            detailRow("Customer", escapeHtml(p.email ?? "—")) +
            detailRow("Type", kindLabel) +
            (p.detail ? detailRow("Detail", escapeHtml(p.detail)) : "") +
            detailRow("When", new Date().toLocaleString()),
        }),
      })
      .then(() => logger.info({ email: p.email, amount }, "Payment email sent"))
      .catch((err: unknown) => logger.error({ err }, "Failed to send payment email"));
  }

  const sms = getSmsClient();
  const fromNumber = process.env.TWILIO_FROM_NUMBER;
  const adminPhone = process.env.ADMIN_PHONE;
  if (sms && fromNumber && adminPhone) {
    sms.messages
      .create({ body: `AIBeatSync: ${amount} ${kindLabel} from ${p.email ?? "customer"}`, from: fromNumber, to: adminPhone })
      .then(() => logger.info({ email: p.email }, "Payment SMS sent"))
      .catch((err: unknown) => logger.error({ err }, "Failed to send payment SMS"));
  }
}

// Notify admin(s) that someone requested a not-yet-live feature (e.g. vocals).
export function notifyFeatureRequest(p: { email?: string | null; feature: string }): void {
  const adminEmail = process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
  const resend = getResend();
  if (resend && adminEmail) {
    resend.emails
      .send({
        from: "AIBeatSync <notifications@aibeatsync.com>",
        to: adminEmail,
        subject: `👋 Feature request: ${p.feature} — ${p.email ?? "a user"}`,
        html: adminEmailHtml({
          heading: `Someone wants: ${escapeHtml(p.feature)}`,
          rows:
            detailRow("Feature", escapeHtml(p.feature), { strong: true }) +
            detailRow("From", escapeHtml(p.email ?? "—")) +
            detailRow("When", new Date().toLocaleString()),
        }),
      })
      .then(() => logger.info({ feature: p.feature }, "Feature-request email sent"))
      .catch((err: unknown) => logger.error({ err }, "Failed to send feature-request email"));
  }
}

/**
 * Gift plan emails: the code to the buyer and, when they gave an address, the
 * gift itself to the recipient. Returns whether every email was sent.
 */
export async function sendGiftEmails(p: { buyerEmail: string | null; gift: GiftMeta; appUrl: string }): Promise<boolean> {
  const resend = getResend();
  if (!resend) return false;
  const { gift } = p;
  const label = giftLabel(gift.plan, gift.months);
  const credits = giftCredits(gift.plan, gift.months).toLocaleString("en-US");
  const redeemUrl = `${p.appUrl}/gift?code=${encodeURIComponent(gift.code)}`;
  const codeBox = `<div style="text-align:center;margin:20px 0"><span style="display:inline-block;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;padding:14px 22px;border:2px dashed #a855f7;border-radius:12px">${escapeHtml(gift.code)}</span></div>`;
  const note = gift.message
    ? `<p style="font-size:15px;line-height:1.6;white-space:pre-wrap;border-left:3px solid #a855f7;padding-left:12px;color:#333">${escapeHtml(gift.message)}</p>`
    : "";
  const what = `${label}: ${credits} credits for AI videos, narration, images, music and video cards, with no charge later.`;
  const sends: Promise<unknown>[] = [];
  if (p.buyerEmail) {
    sends.push(resend.emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: p.buyerEmail,
      subject: `Your AIBeatSync gift code (${label})`,
      html: emailShell(
        `<h1 style="font-size:22px;margin:0 0 12px">Thanks for your gift!</h1>` +
        `<p style="font-size:15px;line-height:1.6">Here's the code for <strong>${escapeHtml(label)}</strong>. ` +
        (gift.recipientEmail
          ? `We've also emailed it to ${escapeHtml(gift.recipientEmail)}.`
          : "Pass it on however you like: in a card, a text or a video card.") + `</p>` +
        codeBox +
        detailTable(detailRow("Gift", escapeHtml(what)) + detailRow("Redeem at", escapeHtml(`${p.appUrl}/gift`))),
      ),
    }));
  }
  if (gift.recipientEmail) {
    const from = gift.fromName ? escapeHtml(gift.fromName) : "Someone";
    sends.push(resend.emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: gift.recipientEmail,
      ...(p.buyerEmail ? { replyTo: p.buyerEmail } : {}),
      subject: `${gift.fromName ? gift.fromName.slice(0, 60) : "Someone"} sent you an AIBeatSync gift 🎁`,
      html: emailShell(
        `<h1 style="font-size:22px;margin:0 0 12px">${from} sent you a gift 🎁</h1>` +
        `<p style="font-size:15px;line-height:1.6">You've been given <strong>${escapeHtml(label)}</strong>: ${credits} credits to turn ideas, photos and music into videos.</p>` +
        note + codeBox + ctaButton(redeemUrl, "Redeem your gift"),
        { footerNote: "Create a free account (or sign in) and enter the code. Nothing to pay, now or later." },
      ),
    }));
  }
  const results = await Promise.allSettled(sends);
  const ok = results.every((r) => r.status === "fulfilled" && !(r.value as { error?: unknown })?.error);
  if (!ok) logger.error({ results: results.map((r) => r.status) }, "Some gift emails failed");
  return ok;
}
