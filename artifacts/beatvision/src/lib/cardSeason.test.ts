import { describe, expect, it } from "vitest";
import { CARD_SEASON_ENDS_AT, cardSeasonLive } from "./cardSeason";

describe("card season", () => {
  it("runs through Valentine's Day, Eastern time", () => {
    expect(cardSeasonLive(Date.parse("2026-12-02T15:00:00Z"))).toBe(true);
    expect(cardSeasonLive(Date.parse("2027-02-15T04:59:00Z"))).toBe(true);
    expect(cardSeasonLive(CARD_SEASON_ENDS_AT)).toBe(false);
  });
});
