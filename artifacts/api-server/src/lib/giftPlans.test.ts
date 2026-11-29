import { describe, expect, it } from "vitest";
import {
  addMonths, giftCredits, giftMetadata, giftPriceCents, giftRedeemBlock, newGiftCode, normalizeGiftCode, parseGiftMeta,
} from "./giftPlans.js";

describe("gift plans", () => {
  it("prices months like the plans, with 12 months at the yearly price", () => {
    expect(giftPriceCents("starter", 1)).toBe(2000);
    expect(giftPriceCents("starter", 3)).toBe(6000);
    expect(giftPriceCents("starter", 12)).toBe(20000);
    expect(giftPriceCents("pro", 1)).toBe(4500);
    expect(giftPriceCents("pro", 3)).toBe(13500);
    expect(giftPriceCents("pro", 12)).toBe(45000);
    expect(giftCredits("pro", 12)).toBe(30000);
    expect(giftCredits("starter", 3)).toBe(3000);
  });

  it("makes readable codes and accepts them typed loosely", () => {
    const code = newGiftCode();
    expect(code).toMatch(/^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(normalizeGiftCode(code.toLowerCase().replace(/-/g, " "))).toBe(code);
    expect(normalizeGiftCode(code.slice(5))).toBe(code);
    expect(normalizeGiftCode("GIFT-0000-1111-IIII")).toBeNull();
    expect(normalizeGiftCode("hello")).toBeNull();
    expect(new Set(Array.from({ length: 200 }, newGiftCode)).size).toBe(200);
  });

  it("round-trips the gift through Stripe metadata and rejects anything else", () => {
    const g = { code: newGiftCode(), plan: "pro" as const, months: 3 as const, recipientEmail: "a@b.co", fromName: "Troy", message: "Enjoy!" };
    expect(parseGiftMeta(giftMetadata(g))).toEqual(g);
    expect(parseGiftMeta({ ...giftMetadata(g), months: "2" })).toBeNull();
    expect(parseGiftMeta({ ...giftMetadata(g), plan: "studio" })).toBeNull();
    expect(parseGiftMeta({ credits: "1000" })).toBeNull();
    const long = giftMetadata({ ...g, message: "x".repeat(900) });
    expect(long["message"]!.length).toBeLessThanOrEqual(300);
  });

  it("adds calendar months without spilling past month ends", () => {
    expect(addMonths(new Date("2026-01-31T12:00:00Z"), 1).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(addMonths(new Date("2026-11-29T00:00:00Z"), 12).toISOString()).toBe("2027-11-29T00:00:00.000Z");
    expect(addMonths(new Date("2026-12-15T00:00:00Z"), 3).toISOString()).toBe("2027-03-15T00:00:00.000Z");
  });

  it("lets free, trial and gifted accounts redeem, not live subscriptions", () => {
    expect(giftRedeemBlock({ subscriptionStatus: "none", stripeSubscriptionId: null }, false)).toBeNull();
    expect(giftRedeemBlock({ subscriptionStatus: "trial", stripeSubscriptionId: null }, false)).toBeNull();
    expect(giftRedeemBlock({ subscriptionStatus: "cancelled", stripeSubscriptionId: "sub_old" }, false)).toBeNull();
    expect(giftRedeemBlock({ subscriptionStatus: "active", stripeSubscriptionId: null }, true)).toBeNull();
    expect(giftRedeemBlock({ subscriptionStatus: "active", stripeSubscriptionId: "sub_1" }, false)).toBe("HAS_SUBSCRIPTION");
    expect(giftRedeemBlock({ subscriptionStatus: "past_due", stripeSubscriptionId: "sub_1" }, false)).toBe("HAS_SUBSCRIPTION");
    expect(giftRedeemBlock({ subscriptionStatus: "active", stripeSubscriptionId: null }, false)).toBe("HAS_OTHER_PLAN");
  });
});
