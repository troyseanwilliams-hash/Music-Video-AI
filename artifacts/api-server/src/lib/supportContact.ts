import { z } from "zod";
import { Resend } from "resend";
import { logger } from "./logger.js";
import { adminEmailHtml, detailRow, escapeHtml } from "./emailTemplates.js";

// Contact form on /support for people who aren't signed in (or don't have an
// account yet). Signed-in users open tickets through POST /support instead.

export const SUPPORT_CATEGORIES = ["billing", "technical", "content", "other"] as const;

export const SupportContactBody = z.object({
  name: z.string().trim().max(80).optional().default(""),
  email: z.string().trim().email("Enter a valid email so we can reply.").max(200),
  category: z.enum(SUPPORT_CATEGORIES).catch("other"),
  subject: z.string().trim().min(1, "Add a subject.").max(200),
  message: z.string().trim().min(1, "Add a message.").max(5000),
  /** Spam trap: hidden field people never fill in. */
  website: z.string().max(200).optional().default(""),
});

export type SupportContact = Omit<z.infer<typeof SupportContactBody>, "website">;

/** Emails a visitor's support message to the admin, with Reply-To set to the visitor. */
export async function sendSupportContact(msg: SupportContact): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!process.env.RESEND_API_KEY || !adminEmail) {
    logger.error("Support contact not sent: RESEND_API_KEY or ADMIN_EMAIL is missing");
    return false;
  }
  try {
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: adminEmail,
      replyTo: msg.email,
      subject: `[Support · visitor] ${msg.subject}`.slice(0, 200),
      html: adminEmailHtml({
        heading: "New support message from a visitor",
        intro: "Sent from the public Help page. Reply to this email to answer them.",
        rows:
          detailRow("From", escapeHtml(msg.name ? `${msg.name} <${msg.email}>` : msg.email)) +
          detailRow("Category", escapeHtml(msg.category)) +
          detailRow("Subject", escapeHtml(msg.subject), { strong: true }) +
          detailRow("Message", `<span style="white-space:pre-wrap">${escapeHtml(msg.message)}</span>`),
      }),
    });
    if ((result as { error?: unknown }).error) throw (result as { error?: unknown }).error;
    return true;
  } catch (err) {
    logger.error({ err }, "Failed to send support contact email");
    return false;
  }
}
