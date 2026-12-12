import { describe, expect, it } from "vitest";
import { GREETING_GROUPS, GREETING_LINES, greetingLinesFor, greetingMessage } from "./holidayGreetings";
import { HOLIDAY_MESSAGE_MAX, HOLIDAY_MESSAGE_MIN } from "./holidayCards";

describe("holiday greeting lines", () => {
  it("preserves every line and ID across Funny, Sentimental and Cheeky for every occasion", () => {
    const holiday = GREETING_LINES.filter((l) => !l.occasion);
    expect(holiday).toHaveLength(40);
    expect(GREETING_GROUPS.map((g) => g.label)).toEqual(["Funny", "Sentimental", "Cheeky"]);
    for (const [theme, counts] of [["classic", [31, 4, 5]], ["birthday", [6, 10, 4]], ["valentine", [6, 11, 3]], ["thankyou", [6, 6, 0]]] as const) {
      expect(GREETING_GROUPS.map((g) => greetingLinesFor(theme, g.id).length)).toEqual(counts);
    }
    expect(GREETING_LINES.map((l) => l.id)).toEqual([
      ...Array.from({ length: 40 }, (_, i) => i + 1),
      ...Array.from({ length: 20 }, (_, i) => i + 101),
      ...Array.from({ length: 20 }, (_, i) => i + 201),
      ...Array.from({ length: 6 }, (_, i) => i + 301),
      ...Array.from({ length: 6 }, (_, i) => i + 311),
    ]);
    expect(new Set(GREETING_LINES.map((l) => l.id)).size).toBe(GREETING_LINES.length);
  });

  it("puts warm family lines in Sentimental and the five edgy holiday lines in Cheeky", () => {
    expect(greetingLinesFor("classic", "sentimental").map((l) => l.id)).toEqual([14, 16, 31, 40]);
    expect(greetingLinesFor("classic", "cheeky").map((l) => l.id)).toEqual([1, 5, 6, 8, 15]);
    expect(GREETING_LINES.find((l) => l.id === 14)?.recordingGroup).toBe("funny");
    expect(GREETING_LINES.find((l) => l.id === 21)?.recordingGroup).toBe("sentimental");
  });

  it("keeps each occasion's lines to its own themes", () => {
    expect(greetingLinesFor("birthday", "funny").every((l) => l.occasion === "birthday")).toBe(true);
    expect(greetingLinesFor("valentine", "sentimental").every((l) => l.occasion === "valentine")).toBe(true);
    expect(greetingLinesFor("classic", "funny").some((l) => l.occasion)).toBe(false);
    const b = greetingLinesFor("birthday", "funny")[0]!;
    expect(greetingMessage(b, "birthday").endsWith("Happy Birthday!")).toBe(true);
    const v = greetingLinesFor("valentine", "funny")[0]!;
    expect(greetingMessage(v, "valentine").endsWith("Happy Valentine's Day!")).toBe(true);
  });

  it("ends each message with the theme greeting and fits the message limits", () => {
    for (const l of GREETING_LINES) {
      for (const theme of ["classic", "winter", "newyear", "cozy", "birthday", "valentine"] as const) {
        const m = greetingMessage(l, theme);
        expect(m.length).toBeGreaterThanOrEqual(HOLIDAY_MESSAGE_MIN);
        expect(m.length).toBeLessThanOrEqual(HOLIDAY_MESSAGE_MAX);
      }
    }
    expect(greetingMessage(GREETING_LINES[0], "hanukkah").endsWith("Happy Hanukkah!")).toBe(true);
    expect(greetingMessage(GREETING_LINES[0], "classic").endsWith("Merry Christmas!")).toBe(true);
    // Line 3 already says "Merry Christmas", so it is not added again.
    const line3 = GREETING_LINES.find((l) => l.id === 3)!;
    expect(greetingMessage(line3, "classic")).toBe(line3.text);
    expect(greetingMessage(line3, "winter").endsWith("Happy Holidays!")).toBe(true);
  });

  it("leaves Christmas lines out for the non-Christmas holiday themes", () => {
    for (const theme of ["winter", "newyear", "cozy", "hanukkah"] as const) {
      const lines = GREETING_GROUPS.flatMap((g) => greetingLinesFor(theme, g.id));
      expect(lines.length).toBeGreaterThan(10);
      expect(lines.some((l) => /christmas|santa|carol|eggnog/i.test(l.text))).toBe(false);
    }
  });

  it("leaves Christmas lines out for Hanukkah", () => {
    const lines = GREETING_GROUPS.flatMap((g) => greetingLinesFor("hanukkah", g.id));
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.some((l) => /christmas|santa/i.test(l.text))).toBe(false);
    expect(GREETING_GROUPS.flatMap((g) => greetingLinesFor("classic", g.id))).toHaveLength(40);
  });
});
