// Cyber Monday 2026 deal: CYBERMONDAY40 (Stripe coupon "CyberMonday40",
// 40% off the first 3 months of any plan). Shown on the site from Cyber
// Monday 12:00 AM Eastern until the code expires (Dec 2, 11:59 PM Eastern).
export const CYBER_MONDAY = {
  code: "CYBERMONDAY40",
  startsAt: Date.parse("2026-11-30T05:00:00Z"), // Mon Nov 30, 12:00 AM EST
  endsAt: Date.parse("2026-12-03T05:00:00Z"), // after Wed Dec 2, 11:59 PM EST
  headline: "Cyber Monday: 40% off your first 3 months of any plan",
  detail: "Use code CYBERMONDAY40 at checkout. Ends Wednesday, Dec 2.",
} as const;

/** True while the deal should show. Paying subscribers can't use it, so they don't see it. */
export function cyberMondayLive(now: number, subscriptionStatus?: string | null): boolean {
  if (subscriptionStatus === "active") return false;
  return now >= CYBER_MONDAY.startsAt && now < CYBER_MONDAY.endsAt;
}
