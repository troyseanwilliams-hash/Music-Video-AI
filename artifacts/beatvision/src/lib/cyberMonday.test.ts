import { describe, expect, it } from "vitest";
import { CYBER_MONDAY, HOLIDAY_SALE, cyberMondayLive, planPromotionAt } from "./cyberMonday";

describe("Cyber Monday deal window", () => {
  it("shows from Monday midnight Eastern through Wednesday night", () => {
    expect(cyberMondayLive(Date.parse("2026-11-30T04:59:59Z"))).toBe(false);
    expect(cyberMondayLive(Date.parse("2026-11-30T05:00:00Z"))).toBe(true);
    expect(cyberMondayLive(Date.parse("2026-12-03T04:58:00Z"))).toBe(true);
    expect(cyberMondayLive(Date.parse("2026-12-03T05:00:00Z"))).toBe(false);
  });

  it("is hidden from paying subscribers", () => {
    expect(cyberMondayLive(Date.parse("2026-12-01T15:00:00Z"), "active")).toBe(false);
    expect(cyberMondayLive(Date.parse("2026-12-01T15:00:00Z"), "trial")).toBe(true);
  });
});

describe("scheduled subscription offers", () => {
  it.each([
    ["2026-11-30T04:59:59.999Z", null],
    ["2026-11-30T05:00:00.000Z", "CYBERMONDAY40"],
    ["2026-12-03T04:59:59.999Z", "CYBERMONDAY40"],
    ["2026-12-03T05:00:00.000Z", "HOLIDAY25"],
    ["2027-01-01T04:59:59.999Z", "HOLIDAY25"],
    ["2027-01-01T05:00:00.000Z", null],
  ])("selects the correct offer at %s", (at, code) => {
    expect(planPromotionAt(Date.parse(at))?.code ?? null).toBe(code);
  });

  it("has no overlap or gap between offers and uses the exact holiday copy", () => {
    expect(CYBER_MONDAY.endsAt).toBe(HOLIDAY_SALE.startsAt);
    expect(`${HOLIDAY_SALE.headline}. ${HOLIDAY_SALE.detail}`).toBe(
      "Holiday sale: 25% off your first 3 months of any plan. Use code HOLIDAY25. Ends Dec 31.",
    );
  });

  it("keeps active subscribers excluded and never treats FIRST15 as a subscription promotion", () => {
    const at = Date.parse("2026-12-20T12:00:00-05:00");
    expect(planPromotionAt(at, "active")).toBeNull();
    expect(planPromotionAt(at, "trial")?.code).toBe("HOLIDAY25");
    expect(planPromotionAt(at, "none")?.code).toBe("HOLIDAY25");
    expect([CYBER_MONDAY.code, HOLIDAY_SALE.code]).not.toContain("FIRST15");
  });
});
