import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
  extractYouTubeVideoId,
  parseTimedTextJson3,
  parseTimedTextXml,
  segmentsToParagraphs,
  selectCaptionTrack,
} from "./youtubeCaptions.js";

describe("extractYouTubeVideoId", () => {
  it("extracts 11-character IDs from all supported YouTube URL formats", () => {
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc123XYZ&t=42")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtube.com/watch?v=dQw4w9WgXcQ&si=track&list=PL123")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=youtu.be")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/shorts/AbC_123-xyz?si=999")).toBe("AbC_123-xyz");
    expect(extractYouTubeVideoId("https://m.youtube.com/shorts/AbC_123-xyz")).toBe("AbC_123-xyz");
    expect(extractYouTubeVideoId("https://www.youtube.com/embed/AbC_123-xyz?rel=0")).toBe("AbC_123-xyz");
    expect(extractYouTubeVideoId("youtu.be/dQw4w9WgXcQ?si=test")).toBe("dQw4w9WgXcQ");
  });

  it("rejects non-YouTube hosts, arbitrary URLs, and malformed video IDs", () => {
    expect(extractYouTubeVideoId("")).toBeNull();
    expect(extractYouTubeVideoId("not a url")).toBeNull();
    expect(extractYouTubeVideoId("https://vimeo.com/123456789")).toBeNull();
    expect(extractYouTubeVideoId("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeVideoId("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=toolong123456")).toBeNull();
    expect(extractYouTubeVideoId("https://www.youtube.com/channel/UC12345678901")).toBeNull();
    expect(extractYouTubeVideoId("javascript:alert(1)")).toBeNull();
    expect(extractYouTubeVideoId("http://127.0.0.1/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});

describe("decodeHtmlEntities", () => {
  it("decodes standard, numeric, and double-encoded YouTube entities", () => {
    expect(decodeHtmlEntities("It&#39;s a &quot;great&quot; day &amp; more")).toBe("It's a \"great\" day & more");
    expect(decodeHtmlEntities("Double &amp;#39;encoded&amp;quot; &#x2014; dash")).toBe("Double 'encoded\" \u2014 dash");
  });
});

describe("selectCaptionTrack", () => {
  it("prefers manually-created English, then auto-generated English, then first available", () => {
    const manualEn = { baseUrl: "https://www.youtube.com/api/timedtext?lang=en", languageCode: "en" };
    const autoEn = { baseUrl: "https://www.youtube.com/api/timedtext?lang=en&kind=asr", languageCode: "en", kind: "asr" };
    const spanish = { baseUrl: "https://www.youtube.com/api/timedtext?lang=es", languageCode: "es" };

    expect(selectCaptionTrack([spanish, autoEn, manualEn])).toBe(manualEn);
    expect(selectCaptionTrack([spanish, autoEn])).toBe(autoEn);
    expect(selectCaptionTrack([spanish])).toBe(spanish);
    expect(selectCaptionTrack([])).toBeNull();
  });
});

describe("parseTimedTextXml and parseTimedTextJson3", () => {
  it("parses XML <text> segments and decodes entities", () => {
    const xml = `<transcript><text start="0.5" dur="2.25">Hello &amp; welcome</text><text start="3.0" dur="1.5">It&#39;s time.</text></transcript>`;
    expect(parseTimedTextXml(xml)).toEqual([
      { startMs: 500, durationMs: 2250, text: "Hello & welcome" },
      { startMs: 3000, durationMs: 1500, text: "It's time." },
    ]);
  });

  it("parses JSON3 events into segments", () => {
    const json3 = JSON.stringify({
      events: [
        { tStartMs: 1200, dDurationMs: 1800, segs: [{ utf8: "First " }, { utf8: "line" }] },
        { tStartMs: 3200, dDurationMs: 1000, segs: [{ utf8: "\n" }] },
      ],
    });
    expect(parseTimedTextJson3(json3)).toEqual([
      { startMs: 1200, durationMs: 1800, text: "First line" },
    ]);
  });
});

describe("segmentsToParagraphs", () => {
  it("splits paragraphs on long pauses and sentence boundaries after soft length", () => {
    const segments = [
      { startMs: 0, durationMs: 2000, text: "Welcome to the show where we talk about building software and creative tools for independent teams." },
      { startMs: 2100, durationMs: 2000, text: "Today we are covering transcripts." },
      { startMs: 7000, durationMs: 2500, text: "After a pause, we start a brand new topic here." },
    ];
    const result = segmentsToParagraphs(segments);
    expect(result).toBe(
      "Welcome to the show where we talk about building software and creative tools for independent teams. Today we are covering transcripts.\n\nAfter a pause, we start a brand new topic here.",
    );
  });

  it("handles unpunctuated auto-captions by breaking at the hard character limit", () => {
    const longChunk = "word ".repeat(35).trim();
    const segments = Array.from({ length: 5 }, (_, i) => ({
      startMs: i * 2000,
      durationMs: 1900,
      text: longChunk,
    }));
    const paragraphs = segmentsToParagraphs(segments).split("\n\n");
    expect(paragraphs.length).toBeGreaterThan(1);
  });
});
