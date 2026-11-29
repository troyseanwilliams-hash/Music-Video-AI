import { describe, expect, it } from "vitest";
import { HOLIDAY_CARD_CREDITS, HOLIDAY_RECORDED_VOICE_CREDITS, HOLIDAY_THEME_IDS, isRecordedVoice, holidayMusicPath, isHolidayMusicPath, TRIAL_HOLIDAY_THEME } from "./holidayCards.js";

describe("holiday cards", () => {
  it("shares one music file per theme and nothing else", () => {
    expect(HOLIDAY_THEME_IDS).toContain(TRIAL_HOLIDAY_THEME);
    for (const t of HOLIDAY_THEME_IDS) expect(isHolidayMusicPath(holidayMusicPath(t))).toBe(true);
    expect(isHolidayMusicPath("/objects/holiday-music/../uploads/x.mp3")).toBe(false);
    expect(isHolidayMusicPath("/objects/uploads/u/classic.mp3")).toBe(false);
  });

  it("charges a small whole number of credits per extra card", () => {
    expect(Number.isSafeInteger(HOLIDAY_CARD_CREDITS)).toBe(true);
    expect(HOLIDAY_CARD_CREDITS).toBeGreaterThan(0);
    expect(HOLIDAY_CARD_CREDITS).toBeLessThanOrEqual(20);
  });

  it("charges the recorded-voice fee only for the person's own uploaded voice", () => {
    expect(HOLIDAY_RECORDED_VOICE_CREDITS).toBe(5);
    expect(isRecordedVoice({ role: "voice", objectPath: "/objects/uploads/u1/a.webm" }, "u1")).toBe(true);
    expect(isRecordedVoice({ role: "voice", objectPath: "/objects/audio/u1/n.mp3" }, "u1")).toBe(false);
    expect(isRecordedVoice({ role: "music", objectPath: "/objects/uploads/u1/a.mp3" }, "u1")).toBe(false);
    expect(isRecordedVoice({ role: "voice", objectPath: "/objects/uploads/u2/a.webm" }, "u1")).toBe(false);
  });
});
