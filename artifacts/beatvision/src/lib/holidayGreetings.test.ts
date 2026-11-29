import { describe, expect, it } from "vitest";
import { GREETING_LINES, greetingLinesFor, greetingMessage } from "./holidayGreetings";
import { HOLIDAY_MESSAGE_MAX, HOLIDAY_MESSAGE_MIN } from "./holidayCards";

describe("holiday greeting lines", () => {
  it("has 20 holiday lines in each group and 10 per group for birthdays and Valentine's", () => {
    const holiday = GREETING_LINES.filter((l) => !l.occasion);
    expect(holiday.filter((l) => l.group === "funny")).toHaveLength(20);
    expect(holiday.filter((l) => l.group === "sentimental")).toHaveLength(20);
    for (const theme of ["birthday", "valentine"] as const) {
      expect(greetingLinesFor(theme, "funny")).toHaveLength(10);
      expect(greetingLinesFor(theme, "sentimental")).toHaveLength(10);
    }
    expect(new Set(GREETING_LINES.map((l) => l.id)).size).toBe(GREETING_LINES.length);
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

  it("leaves Christmas lines out for Hanukkah", () => {
    const lines = [...greetingLinesFor("hanukkah", "funny"), ...greetingLinesFor("hanukkah", "sentimental")];
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.some((l) => /christmas|santa/i.test(l.text))).toBe(false);
    expect(greetingLinesFor("classic", "funny")).toHaveLength(20);
  });
});
