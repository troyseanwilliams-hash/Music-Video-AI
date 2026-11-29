import { describe, expect, it } from "vitest";
import { baseAudioMime, estimateSpeechSec, makeVoiceClip, narrationCredits } from "./NarrationPanel";
import { normalizeAudioClip, serializeAudioClips } from "./audioClipTypes";

describe("Creator Studio narration", () => {
  it("prices narration like the server: 11 credits per 1,000 characters, minimum 11", () => {
    expect(narrationCredits(40)).toBe(11);
    expect(narrationCredits(1000)).toBe(11);
    expect(narrationCredits(1001)).toBe(22);
  });
  it("strips codec parameters from recorder types", () => {
    expect(baseAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(baseAudioMime("audio/mp4")).toBe("audio/mp4");
  });
  it("places a full-length voice clip at the playhead", () => {
    const { clip, trimmed } = makeVoiceClip("Narration: intro", "/objects/a", 12.3, 5, 60);
    expect(clip).toMatchObject({ startSec: 5, durationSec: 12.3, trimStart: 0, volume: 1, role: "voice" });
    expect(trimmed).toBe(false);
  });
  it("trims narration that runs past the end of the timeline and says so", () => {
    const { clip, trimmed } = makeVoiceClip("Narration", "/objects/a", 30, 50, 60);
    expect(clip.durationSec).toBe(10);
    expect(trimmed).toBe(true);
  });
  it("keeps the voice role through save and reload", () => {
    const { clip } = makeVoiceClip("Narration", "/objects/a", 4, 0, 10);
    const [saved] = serializeAudioClips([clip]);
    expect(saved!.role).toBe("voice");
    expect(normalizeAudioClip(saved)!.role).toBe("voice");
    expect(serializeAudioClips([{ ...clip, role: undefined }])[0]).not.toHaveProperty("role");
  });
  it("caps narration at the length the creator sets", () => {
    const { clip, trimmed } = makeVoiceClip("Narration", "/objects/a", 12, 2, 60, { maxSec: 8 });
    expect(clip).toMatchObject({ startSec: 2, durationSec: 8 });
    expect(trimmed).toBe(true);
    expect(makeVoiceClip("Narration", "/objects/a", 6, 2, 60, { maxSec: 8 }).clip.durationSec).toBe(6);
  });
  it("override narration mutes other audio like a music clip", () => {
    expect(makeVoiceClip("N", "/objects/a", 5, 0, 60, { mix: "override" }).clip).not.toHaveProperty("role");
    expect(makeVoiceClip("N", "/objects/a", 5, 0, 60, { mix: "duck" }).clip.role).toBe("voice");
  });
  it("estimates spoken length at about 150 words a minute", () => {
    expect(estimateSpeechSec("one two three four five")).toBe(2);
    expect(estimateSpeechSec("   ")).toBe(0);
  });
});
