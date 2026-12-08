import { describe, expect, it } from "vitest";
import {
  buildSrtFromSegments,
  formatSegmentTimestamp,
  formatTimestampedTranscript,
  transcriptDownloadBaseName,
} from "./videoTranscript";

describe("videoTranscript helpers", () => {
  it("formats segment timestamps as mm:ss", () => {
    expect(formatSegmentTimestamp(0)).toBe("00:00");
    expect(formatSegmentTimestamp(5_400)).toBe("00:05");
    expect(formatSegmentTimestamp(83_000)).toBe("01:23");
    expect(formatSegmentTimestamp(3_904_000)).toBe("65:04");
  });

  it("formats timestamped transcript lines", () => {
    expect(
      formatTimestampedTranscript([
        { startMs: 0, durationMs: 2000, text: "Hello." },
        { startMs: 65_000, durationMs: 1500, text: "Next point." },
      ]),
    ).toBe("00:00 Hello.\n01:05 Next point.");
  });

  it("builds valid SRT cues from segments", () => {
    const srt = buildSrtFromSegments([
      { startMs: 500, durationMs: 2250, text: "Hello world" },
      { startMs: 3000, durationMs: 1500, text: "Second line" },
    ]);
    expect(srt).toBe(
      "1\n00:00:00,500 --> 00:00:02,750\nHello world\n\n2\n00:00:03,000 --> 00:00:04,500\nSecond line\n",
    );
  });

  it("sanitizes download base filenames", () => {
    expect(transcriptDownloadBaseName("My Episode: Part 1!", "dQw4w9WgXcQ")).toBe("my-episode-part-1");
    expect(transcriptDownloadBaseName("   !!!  ", "dQw4w9WgXcQ")).toBe("transcript-dQw4w9WgXcQ");
  });
});
