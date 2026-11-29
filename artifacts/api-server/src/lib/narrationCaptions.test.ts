import { describe, expect, it } from "vitest";
import { alignmentToCaptions, captionFilter, captionLayout, clipCaptionCues, CAPTION_MAX_CHARS } from "./narrationCaptions.js";

// One character every 0.06s, a space taking the same time.
function align(text: string) {
  const characters = [...text];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => i * 0.06),
    character_end_times_seconds: characters.map((_, i) => i * 0.06 + 0.06),
  };
}

describe("narration subtitles", () => {
  it("groups spoken words into short lines that end at sentences", () => {
    const caps = alignmentToCaptions(align("Hello there. This is a much longer sentence that has to be split into lines."));
    expect(caps[0]!.t).toBe("Hello there.");
    expect(caps.every((c) => c.t.length <= CAPTION_MAX_CHARS)).toBe(true);
    expect(caps.map((c) => c.t).join(" ")).toBe("Hello there. This is a much longer sentence that has to be split into lines.");
    for (let i = 1; i < caps.length; i++) expect(caps[i]!.s).toBeGreaterThanOrEqual(caps[i - 1]!.s);
    expect(caps[0]!.s).toBe(0);
    expect(caps[0]!.e).toBeCloseTo(0.72, 2);
  });

  it("returns nothing without timings", () => {
    expect(alignmentToCaptions(null)).toEqual([]);
    expect(alignmentToCaptions({ characters: [], character_start_times_seconds: [], character_end_times_seconds: [] })).toEqual([]);
  });

  it("follows the clip on the timeline and hides trimmed lines", () => {
    const captions = [{ s: 0, e: 1, t: "one" }, { s: 2, e: 3, t: "two" }, { s: 4, e: 5, t: "three" }];
    const clip = { startSec: 10, durationSec: 3, trimStart: 1.5, captions, captionsOn: true };
    // Source 1.5–4.5 plays at 10–13: "two" (2–3 held to 3.5) and the start of "three" (4–4.5).
    expect(clipCaptionCues([clip], 60)).toEqual([
      { start: 10.5, end: 12, text: "two" },
      { start: 12.5, end: 13, text: "three" },
    ]);
    expect(clipCaptionCues([{ ...clip, captionsOn: false }], 60)).toEqual([]);
    expect(clipCaptionCues([clip], 11)).toEqual([{ start: 10.5, end: 11, text: "two" }]);
  });

  it("centres lines near the bottom, higher on vertical video", () => {
    expect(captionLayout(1920, 1080)).toEqual({ px: 49, bottom: 86 });
    expect(captionLayout(1080, 1920)).toEqual({ px: 59, bottom: 269 });
    const f = captionFilter([{ start: 1, end: 2.5, text: "x" }], ["/tmp/a b/c.txt"], 1080, 1920);
    expect(f).toContain("x=(w-text_w)/2");
    expect(f).toContain("enable='between(t,1.00,2.50)'");
    expect(f).toContain("textfile='/tmp/a b/c.txt'");
  });
});
