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
  /** Card theme id (classic, birthday, ...): the email wears the card's own colours. */
  theme?: string;
}

export function cardEmailSubject(senderName: string): string {
  return `${senderName} sent you a video card`;
}

export function cardWatchUrl(token: string): string {
  return `${normalizeAppUrl()}/v/${token}`;
}

/**
 * Per-theme dress for the email: the same gradient and accent the card itself
 * is drawn with (beatvision lib/holidayCards HOLIDAY_LOOKS), plus a garland
 * glyph that suits the theme's decoration. Unknown themes get the brand look.
 */
const THEME_STYLES: Record<string, { from: string; to: string; accent: string; glyph: string }> = {
  classic: { from: "#7a1020", to: "#2a0509", accent: "#e8c46a", glyph: "❄" },
  winter: { from: "#1d4f7a", to: "#071a2c", accent: "#bfe3ff", glyph: "❄" },
  hanukkah: { from: "#16357a", to: "#060f2b", accent: "#d9dde8", glyph: "✦" },
  newyear: { from: "#1a1a1a", to: "#000000", accent: "#e3b94c", glyph: "✦" },
  cozy: { from: "#3b2416", to: "#140b06", accent: "#f0a35a", glyph: "✦" },
  birthday: { from: "#5b2a86", to: "#1c0b33", accent: "#ffd23f", glyph: "✦" },
  valentine: { from: "#b3123f", to: "#3d0414", accent: "#ffc2d1", glyph: "♥" },
  thankyou: { from: "#6b3410", to: "#241105", accent: "#f5c66b", glyph: "✦" },
};
const DEFAULT_STYLE = { from: "#7c3aed", to: "#2563eb", accent: "#c4b5fd", glyph: "✦" };

export function buildCardEmailHtml({ senderName, headline, note, watchUrl, theme }: CardEmailInput): string {
  const style = (theme && THEME_STYLES[theme]) || DEFAULT_STYLE;
  const safeSender = escapeHtml(senderName);
  const safeHeadline = escapeHtml(headline);
  const garland = Array(9).fill(style.glyph).join(" ");
  const noteBlock = note?.trim()
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr>
        <td style="background:#fdf8ec;border-left:4px solid ${style.accent};border-radius:8px;padding:14px 18px;text-align:left">
          <p style="margin:0;font-size:15px;line-height:1.6;color:#5b4a1f;font-style:italic">&ldquo;${escapeHtml(note.trim())}&rdquo;</p>
          <p style="margin:6px 0 0;font-size:12px;color:#a08c4f">— ${safeSender}</p>
        </td></tr></table>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeSender} sent you a video card</title></head>
  <body style="margin:0;background:#14100c;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#fff;border-radius:16px;overflow:hidden;border:2px solid ${style.accent}">
      <tr><td style="background:linear-gradient(135deg,${style.from},${style.to});padding:30px 32px 24px;text-align:center">
        <p style="margin:0 0 14px;font-size:15px;letter-spacing:6px;color:${style.accent}">${garland}</p>
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.2;color:#fff">${safeHeadline}</h1>
        <p style="margin:10px 0 0;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${style.accent}">A video card, just for you</p>
      </td></tr>
      <tr><td style="padding:28px 32px 32px;text-align:center">
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#444">${safeSender} made you a video card and sent it your way.</p>
        ${noteBlock}
        <a href="${escapeHtml(watchUrl)}" style="display:inline-block;background:linear-gradient(135deg,${style.from},${style.to});color:#fff;font-weight:600;font-size:16px;text-decoration:none;padding:14px 38px;border-radius:10px;border:2px solid ${style.accent}">▶ Watch your card</a>
        <p style="margin:26px 0 0;font-size:13px;line-height:1.6;color:#888">Made with AIBeatSync. Want to send one back?<br><a href="${escapeHtml(normalizeAppUrl())}/holiday-card" style="color:${style.from};font-weight:600">Make a free video card</a></p>
      </td></tr>
    </table>
    </td></tr></table>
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
