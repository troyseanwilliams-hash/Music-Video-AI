// Scheduled subscription offers. Stripe—not this display schedule—validates
// redemption and applies discounts. No coupons or promotion codes are created here.
export const CYBER_MONDAY = {
  id: "cyber-monday",
  code: "CYBERMONDAY40",
  startsAt: Date.parse("2026-11-30T05:00:00Z"), // Mon Nov 30, 12:00 AM EST
  endsAt: Date.parse("2026-12-03T05:00:00Z"), // after Wed Dec 2, 11:59 PM EST
  headline: "Cyber Monday: 40% off your first 3 months of any plan",
  detail: "Use code CYBERMONDAY40 at checkout. Ends Wednesday, Dec 2.",
  endLabel: "Ends Wed, Dec 2.",
  dismissKey: "cm2026-banner-dismissed",
  eventPrefix: "cyber_monday",
} as const;

export const HOLIDAY_SALE = {
  id: "holiday",
  code: "HOLIDAY25",
  startsAt: Date.parse("2026-12-03T05:00:00Z"), // Thu Dec 3, 12:00 AM EST
  endsAt: Date.parse("2027-01-01T05:00:00Z"), // Fri Jan 1, 12:00 AM EST
  headline: "Holiday sale: 25% off your first 3 months of any plan",
  detail: "Use code HOLIDAY25. Ends Dec 31.",
  endLabel: "Ends Dec 31.",
  dismissKey: "holiday2026-banner-dismissed",
  eventPrefix: "holiday_sale",
} as const;

export const PLAN_PROMOTIONS = [CYBER_MONDAY, HOLIDAY_SALE] as const;
export type PlanPromotion = (typeof PLAN_PROMOTIONS)[number];

/** Current offer, with an exclusive end so the two promotions never overlap. */
export function planPromotionAt(now: number, subscriptionStatus?: string | null): PlanPromotion | null {
  if (subscriptionStatus === "active") return null;
  return PLAN_PROMOTIONS.find((promotion) => now >= promotion.startsAt && now < promotion.endsAt) ?? null;
}

/** True while the deal should show. Paying subscribers can't use it, so they don't see it. */
export function cyberMondayLive(now: number, subscriptionStatus?: string | null): boolean {
  if (subscriptionStatus === "active") return false;
  return now >= CYBER_MONDAY.startsAt && now < CYBER_MONDAY.endsAt;
}
