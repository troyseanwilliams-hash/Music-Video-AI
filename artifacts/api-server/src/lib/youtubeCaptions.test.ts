import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeHtmlEntities,
  fetchYouTubeTranscript,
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

  it("uses the first link when the same link was pasted twice", () => {
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=6b1qEndMShttps://youtu.be/dQw4w9WgXcQ?si=x")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ https://evil.com/x")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://evil.com/?u=https://youtu.be/dQw4w9WgXcQ")).toBeNull();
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

describe("fetchYouTubeTranscript source fallback", () => {
  // These cover the direct YouTube route only, so the transcript service must be off.
  beforeEach(() => vi.stubEnv("SUPADATA_API_KEY", ""));
  afterEach(() => vi.unstubAllEnvs());
  const captionXml = `<timedtext format="3"><body><p t="0" d="1000">Hello there.</p></body></timedtext>`;
  const okPlayer = {
    playabilityStatus: { status: "OK" },
    videoDetails: { title: "Clip" },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: "https://www.youtube.com/api/timedtext?v=x", languageCode: "en" }] } },
  };
  const botPlayer = { playabilityStatus: { status: "LOGIN_REQUIRED", reason: "Sign in to confirm you're not a bot" } };
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  it("falls back to the next app client when the first is refused", async () => {
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url.includes("/player")) {
        const client = JSON.parse(String(init?.body)).context.client.clientName;
        return json(client === "ANDROID" ? botPlayer : okPlayer);
      }
      return new Response(captionXml, { status: 200 });
    }) as typeof fetch;
    const result = await fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl);
    expect(result.text).toBe("Hello there.");
  });

  it("reports blocked_by_youtube with per-source diagnostics when every source is refused", async () => {
    const fetchImpl = (async (url: string) => {
      if (url.includes("/player")) return json(botPlayer);
      return new Response("<html>confirm you're not a bot</html>", { status: 200 });
    }) as typeof fetch;
    await expect(fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl)).rejects.toMatchObject({
      code: "blocked_by_youtube",
      attempts: [
        { source: "android", outcome: "playability_login_required" },
        { source: "ios", outcome: "playability_login_required" },
        { source: "watch_page", outcome: "blocked_by_youtube" },
      ],
    });
  });

  it("treats an empty caption file as a refusal, not as missing captions", async () => {
    const fetchImpl = (async (url: string) => {
      if (url.includes("/player") || url.includes("/watch")) return url.includes("/watch") ? new Response("", { status: 500 }) : json(okPlayer);
      return new Response("", { status: 200 });
    }) as typeof fetch;
    await expect(fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl)).rejects.toMatchObject({ code: "blocked_by_youtube" });
  });
});

describe("fetchYouTubeTranscript via the transcript service", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the service first and never contacts YouTube's player when it succeeds", async () => {
    vi.stubEnv("SUPADATA_API_KEY", "test-key");
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.startsWith("https://api.supadata.ai/")) {
        expect(new URL(url).searchParams.get("mode")).toBe("native");
        expect((init?.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
        return new Response(JSON.stringify({ lang: "en", content: [{ text: "Hi &amp; welcome.", offset: 1000, duration: 2000 }] }), { status: 200 });
      }
      if (url.includes("/oembed")) return new Response(JSON.stringify({ title: "My Video" }), { status: 200 });
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;
    const result = await fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl);
    expect(result).toMatchObject({ title: "My Video", language: "en", text: "Hi & welcome.", segments: [{ startMs: 1000, durationMs: 2000 }] });
    expect(calls.some((u) => u.includes("/player"))).toBe(false);
  });

  it("falls back to direct YouTube access when the service rejects the key", async () => {
    vi.stubEnv("SUPADATA_API_KEY", "bad-key");
    const fetchImpl = (async (url: string) => {
      if (url.startsWith("https://api.supadata.ai/")) return new Response("{}", { status: 401 });
      if (url.includes("/player")) {
        return new Response(JSON.stringify({
          playabilityStatus: { status: "OK" },
          captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: "https://www.youtube.com/api/timedtext?v=x", languageCode: "en" }] } },
        }), { status: 200 });
      }
      return new Response(`<timedtext><body><p t="0" d="900">Fallback.</p></body></timedtext>`, { status: 200 });
    }) as typeof fetch;
    const result = await fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl);
    expect(result.text).toBe("Fallback.");
  });

  it("reports no_captions when the service would need AI transcription", async () => {
    vi.stubEnv("SUPADATA_API_KEY", "test-key");
    const fetchImpl = (async () => new Response(JSON.stringify({ jobId: "j" }), { status: 202 })) as typeof fetch;
    await expect(fetchYouTubeTranscript("dQw4w9WgXcQ", fetchImpl)).rejects.toMatchObject({ code: "no_captions" });
  });
});
