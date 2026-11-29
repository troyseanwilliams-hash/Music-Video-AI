import { describe, expect, it } from "vitest";
import { cyberMondayLive } from "./cyberMonday";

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
