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
    ? "Cyber Monday: turn your photos into a holiday video card (free) + 40% off"
    : "New: turn your photos into holiday video cards, unlimited with your plan";
}

const FEATURES: [string, string][] = [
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
  variant === "offer"
    ? "Your first card is free. After that each card is 10 credits, and new accounts start with 150 free credits."
    : "Make as many as you like with your plan, in every theme.";

/** What a card is, in one paragraph (shared by the HTML and text versions). */
const HOLIDAY_PITCH = "Add a few family photos (or let AI create them), pick a theme (Christmas, Hanukkah, New Year, birthdays or Valentine's Day) and a background, then choose one of our ready-made messages, funny or heartfelt, or write your own. A warm AI voice reads it over festive music, or record your own voice right in your browser and we'll add captions of what you say. It's ready to text or post to family and friends in minutes.";

export function bfHolidayLink(variant: BfVariant): string {
  return `https://aibeatsync.com/holiday-card?utm_source=email&utm_medium=email&utm_campaign=cybermonday2026&utm_content=email1_holiday_${variant}`;
}

/** Preview strip cut from a real card, served from the site. */
export const BF_HOLIDAY_IMAGE = "https://aibeatsync.com/email-holiday-card.jpg";

export function bfLink(variant: BfVariant): string {
  return `https://aibeatsync.com/editor?utm_source=email&utm_medium=email&utm_campaign=cybermonday2026&utm_content=email1_${variant}`;
}

export function bfEmailHtml(opts: { variant: BfVariant; unsubUrl: string; firstName?: string | null }): string {
  const name = opts.firstName?.trim() ? escapeHtml(opts.firstName.trim().slice(0, 40)) : "there";
  const li = ([b, t]: [string, string]) => `<li style="margin:0 0 8px"><strong>${b}</strong> ${t}</li>`;
  const offer = opts.variant === "offer"
    ? `<div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#1f1a33;border:1px solid #4b3a8a"><strong style="color:#fff">Cyber Monday: 40% off your first 3 months of any plan.</strong> Plans include unlimited cards with no aibeatsync.com tag, plus everything below. Use code <strong style="color:#c9b6ff;letter-spacing:1px">CYBERMONDAY40</strong> at checkout, through Wednesday, Dec 2.</div>`
    : `<div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#1f1a33;border:1px solid #4b3a8a"><strong style="color:#fff">Thanks for being a subscriber.</strong> Holiday cards in every theme, and everything below, are already in your plan.</div>`;
  const preview = opts.variant === "offer"
    ? "Add family photos, write a message, then pick a voice or record your own. Your first card is free, and plans are 40% off through Wednesday."
    : "Add family photos, write a message, then pick a voice or record your own. Make as many cards as you like with your plan.";
  return `<!doctype html><html><body style="margin:0;background:#0b0b10;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#e8e8ef">
<div style="display:none;max-height:0;overflow:hidden">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b10"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#14141c;border-radius:16px;border:1px solid #26263a">
<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:800;color:#fff">AIBeatSync</div>
<div style="margin-top:4px;font-size:13px;color:#9a9ab0">Turn any audio into short videos</div></td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.6">
<p style="margin:0 0 14px">Hi ${name},</p>
<p style="margin:0 0 14px">This year, send a card that talks. <strong style="color:#fff">AIBeatSync now makes holiday video cards.</strong></p>
<a href="${bfHolidayLink(opts.variant)}" style="display:block;margin:0 0 14px"><img src="${BF_HOLIDAY_IMAGE}" width="504" alt="A holiday video card: a Merry Christmas title, family photos by the tree, and a closing message" style="display:block;width:100%;max-width:504px;height:auto;border-radius:12px;border:1px solid #7a1020"></a>
<p style="margin:0 0 14px">${HOLIDAY_PITCH}</p>
<p style="margin:0 0 14px">${holidayNote(opts.variant)}</p>
<p style="margin:20px 0;text-align:center"><a href="${bfHolidayLink(opts.variant)}" style="display:inline-block;background:#b3122b;background:linear-gradient(90deg,#b3122b,#7a1020);color:#fff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px">Make your holiday card &rarr;</a></p>
${offer}
<p style="margin:22px 0 8px;font-weight:700;color:#fff">Also new: videos with a presenter</p>
<p style="margin:0 0 14px">Drop in a recording of yourself and pick a layout: a corner circle, side-by-side or stacked for Shorts, with clips, images and captions playing alongside. <a href="${bfLink(opts.variant)}" style="color:#c9b6ff;font-weight:700">Try it in Creator Studio &rarr;</a></p>
<p style="margin:18px 0 8px;font-weight:700;color:#fff">And this week's other upgrades:</p>
<ul style="margin:0 0 20px;padding-left:20px">${FEATURES.map(li).join("")}</ul>
<p style="margin:0 0 24px">Your friends at AIBeatSync</p>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #26263a;font-size:12px;line-height:1.5;color:#7a7a90">
You're getting this because you have an AIBeatSync account with email updates on. <a href="${opts.unsubUrl}" style="color:#9a9ab0">Unsubscribe</a>.<br>${BF_MAILING_ADDRESS}</td></tr>
</table></td></tr></table></body></html>`;
}

export function bfEmailText(variant: BfVariant, unsubUrl: string): string {
  return [
    "This year, send a card that talks. AIBeatSync now makes holiday video cards.",
    "",
    HOLIDAY_PITCH,
    "",
    holidayNote(variant),
    `Make your holiday card: ${bfHolidayLink(variant)}`,
    "",
    variant === "offer"
      ? "Cyber Monday: 40% off your first 3 months of any plan. Plans include unlimited cards with no aibeatsync.com tag, plus everything else. Use code CYBERMONDAY40 at checkout, through Wednesday, Dec 2."
      : "Thanks for being a subscriber. Holiday cards in every theme are already in your plan.",
    "",
    "Also new: videos with a presenter. Drop in a recording of yourself and pick a layout.",
    `Try it in Creator Studio: ${bfLink(variant)}`,
    "",
    ...FEATURES.map(([b, t]) => `- ${b} ${t}`),
    "",
    "Your friends at AIBeatSync",
    "",
    `Unsubscribe: ${unsubUrl}`,
    BF_MAILING_ADDRESS,
  ].join("\n");
}
