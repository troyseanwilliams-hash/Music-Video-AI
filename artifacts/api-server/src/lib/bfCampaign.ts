// Cyber Monday 2026, Email 1. Two versions: free and trial users get the
// CYBERMONDAY40 offer; paying subscribers (who can't use a new-subscription
// code) get the feature news without it. Every email carries a one-click
// unsubscribe link and the business mailing address (CAN-SPAM).
import { escapeHtml } from "./emailTemplates.js";

export const BF_CAMPAIGN_ID = "bf2026-email1";
export const BF_FROM = "Your friends at AIBeatSync <notifications@aibeatsync.com>";
export const BF_MAILING_ADDRESS = "AIBeatSync · 945 Ironwood Dr · Carmel, IN 46033";
/** The offer ends Wed Dec 2, 2026, 11:59 pm Eastern (Stripe code expires then too). */
export const BF_ENDS_AT = new Date("2026-12-03T04:59:59Z");

export type BfVariant = "offer" | "subscriber";

/** Paying subscribers get the news without a code meant for new subscriptions. */
export function bfVariantFor(subscriptionStatus: string | null | undefined): BfVariant {
  return subscriptionStatus === "active" || subscriptionStatus === "past_due" ? "subscriber" : "offer";
}

export function bfSubject(variant: BfVariant): string {
  return variant === "offer"
    ? "Cyber Monday: 40% off + make YouTube-style videos with a presenter"
    : "New in AIBeatSync: presenter layouts, narration with subtitles, and your own watermark";
}

const FEATURES: [string, string][] = [
  ["Holiday video cards:", "turn your photos into a narrated holiday card for family and friends. Your first one is free"],
  ["AI narration in 38 voices:", "type a script and pick a voice, or record your own, right on the timeline"],
  ["Subtitles timed to the voice:", "each line appears as it is spoken (Starter, Pro and Studio plans)"],
  ["Title and info cards:", "title, data, big-number and name-bar cards in your colours"],
  ["Your watermark and brand kit:", "stamp your channel name or logo on every frame and save your look"],
  ["Smarter prompts:", "describe your idea and AI writes a detailed scene plan for you"],
  ["Smoother AI video:", "scenes now move naturally from the images you approve"],
  ["More videos per credit:", "our value engine is now the default"],
  ["Fairer lip sync:", "you only pay for the seconds you make"],
];

const holidayNote = (variant: BfVariant) =>
  variant === "offer" ? "Your first card is free." : "Make as many as you like with your plan, in every theme.";

export function bfHolidayLink(variant: BfVariant): string {
  return `https://aibeatsync.com/holiday-card?utm_source=email&utm_medium=email&utm_campaign=cybermonday2026&utm_content=email1_holiday_${variant}`;
}

export function bfLink(variant: BfVariant): string {
  return `https://aibeatsync.com/editor?utm_source=email&utm_medium=email&utm_campaign=cybermonday2026&utm_content=email1_${variant}`;
}

export function bfEmailHtml(opts: { variant: BfVariant; unsubUrl: string; firstName?: string | null }): string {
  const name = opts.firstName?.trim() ? escapeHtml(opts.firstName.trim().slice(0, 40)) : "there";
  const li = ([b, t]: [string, string]) => `<li style="margin:0 0 8px"><strong>${b}</strong> ${t}</li>`;
  const offer = opts.variant === "offer"
    ? `<div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#1f1a33;border:1px solid #4b3a8a"><strong style="color:#fff">Cyber Monday: 40% off your first 3 months of any plan.</strong> Use code <strong style="color:#c9b6ff;letter-spacing:1px">CYBERMONDAY40</strong> at checkout, through Wednesday, Dec 2.</div>`
    : `<div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#1f1a33;border:1px solid #4b3a8a"><strong style="color:#fff">Thanks for being a subscriber.</strong> Everything above is already in your plan. Open Creator Studio and try it.</div>`;
  const preview = opts.variant === "offer"
    ? "Presenter layouts, narration with subtitles, your own watermark. 40% off through Wednesday."
    : "Presenter layouts, narration and your own watermark are in your plan now.";
  return `<!doctype html><html><body style="margin:0;background:#0b0b10;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#e8e8ef">
<div style="display:none;max-height:0;overflow:hidden">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b10"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#14141c;border-radius:16px;border:1px solid #26263a">
<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:800;color:#fff">AIBeatSync</div>
<div style="margin-top:4px;font-size:13px;color:#9a9ab0">Turn any audio into short videos</div></td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.6">
<p style="margin:0 0 14px">Hi ${name},</p>
<p style="margin:0 0 14px">This week AIBeatSync learned a new trick: <strong style="color:#fff">videos with a presenter.</strong></p>
<p style="margin:0 0 14px">Drop in a recording of yourself (or anyone) and pick a layout: a presenter in a corner circle, side-by-side split screen, or stacked for Shorts. Your content plays alongside: clips, images, AI scenes and captions. It's the format the big YouTube channels use, in one click.</p>
<p style="margin:18px 0 8px;font-weight:700;color:#fff">Also new this week:</p>
<ul style="margin:0 0 14px;padding-left:20px">${FEATURES.map(li).join("")}</ul>
${offer}
<p style="margin:24px 0;text-align:center"><a href="${bfLink(opts.variant)}" style="display:inline-block;background:#7c3aed;background:linear-gradient(90deg,#7c3aed,#3b82f6);color:#fff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px">Make your first presenter video &rarr;</a></p>
<div style="margin:0 0 24px;padding:16px 18px;border-radius:12px;background:#2a0509;border:1px solid #7a1020"><strong style="color:#fff">Just in time for the holidays: video cards.</strong> Add a few family photos, write a message, and pick a voice to read it over holiday music. ${holidayNote(opts.variant)} <a href="${bfHolidayLink(opts.variant)}" style="color:#e8c46a;font-weight:700">Make a holiday card &rarr;</a></div>
<p style="margin:0 0 24px">Your friends at AIBeatSync</p>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #26263a;font-size:12px;line-height:1.5;color:#7a7a90">
You're getting this because you have an AIBeatSync account with email updates on. <a href="${opts.unsubUrl}" style="color:#9a9ab0">Unsubscribe</a>.<br>${BF_MAILING_ADDRESS}</td></tr>
</table></td></tr></table></body></html>`;
}

export function bfEmailText(variant: BfVariant, unsubUrl: string): string {
  return [
    "This week AIBeatSync learned a new trick: videos with a presenter.",
    "",
    ...FEATURES.map(([b, t]) => `- ${b} ${t}`),
    "",
    variant === "offer"
      ? "Cyber Monday: 40% off your first 3 months of any plan. Use code CYBERMONDAY40 at checkout, through Wednesday, Dec 2."
      : "Thanks for being a subscriber. Everything above is already in your plan.",
    "",
    `Make your first presenter video: ${bfLink(variant)}`,
    "",
    `Just in time for the holidays: video cards. Add family photos, write a message, and pick a voice to read it over holiday music. ${holidayNote(variant)} ${bfHolidayLink(variant)}`,
    "",
    "Your friends at AIBeatSync",
    "",
    `Unsubscribe: ${unsubUrl}`,
    BF_MAILING_ADDRESS,
  ].join("\n");
}
