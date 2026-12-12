// "Email this card": a card owner sends a finished video card to a recipient
// from the finished-card screen. The email carries a public watch link
// (/v/:token, the video's share token) rather than the file itself, so it
// always fits in an inbox and the recipient just presses play.
//
// Sending uses the Resend REST API via fetch, the same pattern as
// renderEmail.ts. Unlike the render notifications this send is user-initiated,
// so failures throw and the route reports them honestly.

import { escapeHtml } from "./emailTemplates.js";
import { normalizeAppUrl } from "./renderEmail.js";

const FROM = "AIBeatSync <notifications@aibeatsync.com>";

export interface CardEmailInput {
  senderName: string;
  headline: string;
  note?: string;
  watchUrl: string;
}

export function cardEmailSubject(senderName: string): string {
  return `${senderName} sent you a video card`;
}

export function cardWatchUrl(token: string): string {
  return `${normalizeAppUrl()}/v/${token}`;
}

export function buildCardEmailHtml({ senderName, headline, note, watchUrl }: CardEmailInput): string {
  const safeSender = escapeHtml(senderName);
  const safeHeadline = escapeHtml(headline);
  const noteBlock = note?.trim()
    ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#444;font-style:italic">&ldquo;${escapeHtml(note.trim())}&rdquo;</p>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeSender} sent you a video card</title></head>
  <body style="margin:0;background:#0b0714;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <div style="max-width:480px;margin:40px auto;padding:40px 32px;background:#fff;border-radius:16px;text-align:center">
      <span style="display:inline-block;background:linear-gradient(90deg,#7c3aed,#2563eb);color:#fff;font-weight:700;font-size:18px;padding:8px 18px;border-radius:10px;margin-bottom:20px">AIBeatSync</span>
      <h1 style="font-size:22px;margin:8px 0 6px;color:#111">${safeHeadline}</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#444">${safeSender} made you a video card and sent it your way.</p>
      ${noteBlock}
      <a href="${escapeHtml(watchUrl)}" style="display:inline-block;background:linear-gradient(90deg,#7c3aed,#2563eb);color:#fff;font-weight:600;font-size:16px;text-decoration:none;padding:14px 36px;border-radius:10px">Watch your card</a>
      <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#888">Made with AIBeatSync. Want to send one back?<br><a href="${escapeHtml(normalizeAppUrl())}/holiday-card" style="color:#7c3aed">Make a free video card</a></p>
    </div>
  </body></html>`;
}

/** Sends the card email. Throws on any failure so the caller can report it. */
export async function sendCardEmail(input: CardEmailInput & { to: string; replyTo?: string }): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Email is not configured.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: input.to,
      subject: cardEmailSubject(input.senderName),
      html: buildCardEmailHtml(input),
      ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend API ${res.status}: ${await res.text().catch(() => "")}`);
  }
}
