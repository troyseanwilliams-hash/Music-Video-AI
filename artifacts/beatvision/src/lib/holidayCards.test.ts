import { describe, expect, it } from "vitest";
import { holidayTimeline, HOLIDAY_THEME_IDS, INTRO_SEC, OUTRO_SEC, VOICE_START_SEC, MIN_PHOTO_SEC } from "./holidayCards";

describe("holiday card timing", () => {
  it("gives each photo at least 3 seconds without a voice", () => {
    expect(holidayTimeline(4, 0)).toEqual({ photoSec: 3, total: INTRO_SEC + OUTRO_SEC + 12 });
  });
  it("runs long enough for the whole voice", () => {
    const { photoSec, total } = holidayTimeline(3, 40);
    expect(total).toBeGreaterThanOrEqual(VOICE_START_SEC + 40);
    expect(photoSec).toBeGreaterThanOrEqual(MIN_PHOTO_SEC);
  });
  it("matches the server's theme list", () => {
    expect(HOLIDAY_THEME_IDS).toEqual(["classic", "winter", "hanukkah", "newyear", "cozy", "birthday", "valentine", "thankyou"]);
  });
});
