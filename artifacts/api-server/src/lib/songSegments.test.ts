import { describe, expect, it } from "vitest";
import { songSegmentNotes } from "./songSegments.js";

const segs = [0, 10, 20].map((startTime) => ({ startTime, duration: 10 }));

describe("songSegmentNotes", () => {
  it("labels each segment with its song part and energy", () => {
    const r = songSegmentNotes(segs, {
      sections: [
        { startTime: 0, endTime: 12, label: "verse", energy: 0.3 },
        { startTime: 12, endTime: 30, label: "chorus", energy: 0.9 },
      ],
    });
    expect(r.segments).toEqual([
      { section: "verse", energy: "low" },
      { section: "chorus", energy: "high" },
      { section: "chorus", energy: "high" },
    ]);
    expect(r.usedSections).toBe(true);
    expect(r.usedLyrics).toBe(false);
  });

  it("puts timed lyric lines on the segments where they are sung", () => {
    const r = songSegmentNotes(segs, { lyrics: "[00:02.00]Hello night\n[00:12.00]We run\n[00:15.00]Into the light", songDuration: 30 });
    expect(r.segments[0]!.sung).toBe("Hello night");
    expect(r.segments[1]!.sung).toBe("We run / Into the light");
    expect(r.usedLyrics).toBe(true);
  });

  it("ignores missing analysis and lyrics", () => {
    const r = songSegmentNotes(segs, {});
    expect(r.segments).toEqual([{}, {}, {}]);
    expect(r.usedSections || r.usedLyrics).toBe(false);
  });
});
