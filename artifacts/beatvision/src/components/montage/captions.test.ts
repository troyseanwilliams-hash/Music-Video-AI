import { describe, expect, it } from "vitest";
import { captionAt, captionsToLrc, clipCaptionCues, normalizeCaptions } from "./captions";
import { normalizeAudioClip, serializeAudioClips } from "./audioClipTypes";
import { makeVoiceClip } from "./NarrationPanel";

const captions = [{ s: 0, e: 1, t: "Hello there." }, { s: 1.2, e: 2, t: "Second line" }];

describe("narration subtitles in the editor", () => {
  it("shows the line at the playhead, offset by the clip start", () => {
    const { clip } = makeVoiceClip("Narration", "/objects/a.mp3", 3, 5, 60, { captions, captionsOn: true });
    const cues = clipCaptionCues([clip], 60);
    expect(captionAt(cues, 5.5)).toBe("Hello there.");
    expect(captionAt(cues, 6.1)).toBe("Hello there.");
    expect(captionAt(cues, 6.3)).toBe("Second line");
    expect(captionAt(cues, 4)).toBeNull();
  });

  it("saves and restores captions with the clip", () => {
    const { clip } = makeVoiceClip("Narration", "/objects/a.mp3", 3, 0, 60, { captions, captionsOn: true });
    const [saved] = serializeAudioClips([clip]);
    expect(saved).toMatchObject({ captions, captionsOn: true });
    expect(normalizeAudioClip(saved)).toMatchObject({ captions, captionsOn: true });
    const { clip: plain } = makeVoiceClip("Voiceover", "/objects/b.mp3", 3, 0, 60);
    expect(serializeAudioClips([plain])[0]).not.toHaveProperty("captions");
  });

  it("drops malformed caption data", () => {
    expect(normalizeCaptions([{ s: 0, e: 1, t: "ok" }, { s: "x" }, null, { s: 0, e: 1, t: "  " }])).toEqual([{ s: 0, e: 1, t: "ok" }]);
    expect(normalizeCaptions("nope")).toBeUndefined();
  });

  it("turns narration timings into timed lyric lines for story videos", () => {
    expect(captionsToLrc([{ s: 61.5, e: 63, t: "Later line" }, { s: 0.2, e: 1, t: "First line" }]))
      .toBe("[00:00.20]First line\n[01:01.50]Later line");
    expect(captionsToLrc(undefined)).toBe("");
  });
});
