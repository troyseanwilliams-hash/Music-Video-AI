import { describe, expect, it } from "vitest";
import { baseAudioLevel, VOICE_DUCK_LEVEL } from "./editorAudioClips.js";

describe("narration ducking", () => {
  it("leaves the base audio untouched when no clip is active", () => {
    expect(baseAudioLevel([])).toBe(1);
  });
  it("mutes the base audio under a music clip (unchanged behaviour)", () => {
    expect(baseAudioLevel([{ volume: 0.8 }])).toBe(0);
    expect(baseAudioLevel([{ volume: 0.8, role: "music" }])).toBe(0);
  });
  it("lowers instead of muting under narration", () => {
    expect(baseAudioLevel([{ volume: 1, role: "voice" }])).toBe(VOICE_DUCK_LEVEL);
  });
  it("mutes when narration and a music clip overlap", () => {
    expect(baseAudioLevel([{ volume: 1, role: "voice" }, { volume: 0.5 }])).toBe(0);
  });
  it("ignores silent clips", () => {
    expect(baseAudioLevel([{ volume: 0, role: "music" }])).toBe(1);
    expect(baseAudioLevel([{ volume: 0 }, { volume: 1, role: "voice" }])).toBe(VOICE_DUCK_LEVEL);
  });
});
