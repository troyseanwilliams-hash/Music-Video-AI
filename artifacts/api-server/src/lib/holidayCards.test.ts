import { describe, expect, it } from "vitest";
import { HOLIDAY_THEME_IDS, holidayMusicPath, isHolidayMusicPath, TRIAL_HOLIDAY_THEME } from "./holidayCards.js";

describe("holiday cards", () => {
  it("shares one music file per theme and nothing else", () => {
    expect(HOLIDAY_THEME_IDS).toContain(TRIAL_HOLIDAY_THEME);
    for (const t of HOLIDAY_THEME_IDS) expect(isHolidayMusicPath(holidayMusicPath(t))).toBe(true);
    expect(isHolidayMusicPath("/objects/holiday-music/../uploads/x.mp3")).toBe(false);
    expect(isHolidayMusicPath("/objects/uploads/u/classic.mp3")).toBe(false);
  });
});
