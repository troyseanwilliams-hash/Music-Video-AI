/**
 * Gift plans: someone pays once for 1, 3 or 12 months of Starter or Pro and
 * gets a code to give. The recipient redeems the code on /gift and gets an
 * active plan for those months with all of the gift's credits up front (the
 * same way yearly plans work). Nothing renews and nothing is charged later.
 *
 * Stripe is the ledger: the payment's metadata holds the code and the gift.
 * A credit_grants row keyed "gift:<payment intent id>" makes each code
 * redeemable once.
 */
import { randomInt } from "crypto";

export const GIFT_PLANS = {
  starter: { name: "Starter", monthlyCents: 2000, monthlyCredits: 1000, yearCents: 20000 },
  pro: { name: "Pro", monthlyCents: 4500, monthlyCredits: 2500, yearCents: 45000 },
} as const;
export type GiftPlan = keyof typeof GIFT_PLANS;
export const GIFT_PLAN_IDS = Object.keys(GIFT_PLANS) as [GiftPlan, ...GiftPlan[]];
export const GIFT_MONTHS = [1, 3, 12] as const;
export type GiftMonths = (typeof GIFT_MONTHS)[number];

export const GIFT_MESSAGE_MAX = 300;
export const GIFT_NAME_MAX = 60;
/** Stripe metadata kind marking a gift payment. */
export const GIFT_KIND = "gift_plan";

/** Price in cents. 12 months is the yearly price (two months free). */
export function giftPriceCents(plan: GiftPlan, months: GiftMonths): number {
  const p = GIFT_PLANS[plan];
  return months === 12 ? p.yearCents : p.monthlyCents * months;
}

/** All of the gift's credits, granted when it is redeemed. */
export function giftCredits(plan: GiftPlan, months: GiftMonths): number {
  return GIFT_PLANS[plan].monthlyCredits * months;
}

export function giftLabel(plan: GiftPlan, months: GiftMonths): string {
  return `AIBeatSync ${GIFT_PLANS[plan].name}, ${months === 1 ? "1 month" : `${months} months`}`;
}

export function giftOptions() {
  return GIFT_PLAN_IDS.map((plan) => ({
    plan,
    name: GIFT_PLANS[plan].name,
    monthlyCredits: GIFT_PLANS[plan].monthlyCredits,
    lengths: GIFT_MONTHS.map((months) => ({
      months,
      priceCents: giftPriceCents(plan, months),
      credits: giftCredits(plan, months),
    })),
  }));
}

// No 0/O/1/I/L so codes read cleanly aloud and on paper.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** e.g. GIFT-7KQ2-MX9P-R4TD */
export function newGiftCode(): string {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `GIFT-${part()}-${part()}-${part()}`;
}

/** Upper-cases, drops spaces and fixes dashes; null when it can't be a code. */
export function normalizeGiftCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = s.startsWith("GIFT") ? s.slice(4) : s;
  if (body.length !== 12 || [...body].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return `GIFT-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}`;
}

export interface GiftMeta {
  code: string;
  plan: GiftPlan;
  months: GiftMonths;
  recipientEmail: string | null;
  fromName: string | null;
  message: string | null;
}

/** Reads a gift back out of Stripe metadata; null when it isn't a valid gift. */
export function parseGiftMeta(meta: Record<string, string> | null | undefined): GiftMeta | null {
  if (!meta || meta["kind"] !== GIFT_KIND) return null;
  const code = normalizeGiftCode(meta["giftCode"] ?? "");
  const plan = meta["plan"] as GiftPlan;
  const months = Number(meta["months"]) as GiftMonths;
  if (!code || !GIFT_PLAN_IDS.includes(plan) || !GIFT_MONTHS.includes(months)) return null;
  return {
    code,
    plan,
    months,
    recipientEmail: meta["recipientEmail"] || null,
    fromName: meta["fromName"] || null,
    message: meta["message"] || null,
  };
}

export function giftMetadata(g: GiftMeta): Record<string, string> {
  return {
    kind: GIFT_KIND,
    giftCode: g.code,
    plan: g.plan,
    months: String(g.months),
    recipientEmail: g.recipientEmail ?? "",
    fromName: (g.fromName ?? "").slice(0, GIFT_NAME_MAX),
    message: (g.message ?? "").slice(0, GIFT_MESSAGE_MAX),
  };
}

/** Adds calendar months (UTC), clamping to the month's last day. */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Credit-grant marker that makes a gift redeemable once. */
export const giftGrantKey = (paymentIntentId: string) => `gift:${paymentIntentId}`;

export type GiftRedeemBlock = "HAS_SUBSCRIPTION" | "HAS_OTHER_PLAN" | null;

/**
 * Who can redeem: anyone without a paid plan, or someone already on a gift
 * (it extends). A Stripe subscription or another comped plan must end first.
 */
export function giftRedeemBlock(user: {
  subscriptionStatus: string | null;
  stripeSubscriptionId: string | null;
}, onGift: boolean): GiftRedeemBlock {
  const status = user.subscriptionStatus ?? "none";
  if (status !== "active" && status !== "past_due") return null;
  if (user.stripeSubscriptionId) return "HAS_SUBSCRIPTION";
  return onGift ? null : "HAS_OTHER_PLAN";
}
