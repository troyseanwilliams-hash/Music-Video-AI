import { describe, expect, it } from "vitest";
import { alignScriptToSpeech, captionsForRecording, type TimedWord } from "./recordingCaptions.js";

const spoken = (text: string, gap = 0.4): TimedWord[] =>
  text.split(" ").map((t, i) => ({ t, s: i * gap, e: i * gap + gap * 0.8 }));

describe("recorded voice captions", () => {
  it("uses the customer's spelling when they read their script", () => {
    const heard = spoken("Merry Christmas from the Williams family and grandma jo");
    const words = alignScriptToSpeech("Merry Christmas from the Williams family and Grandma Jo!", heard)!;
    expect(words.map((w) => w.t).join(" ")).toBe("Merry Christmas from the Williams family and Grandma Jo!");
    expect(words[8]!.s).toBe(heard[8]!.s);
  });

  it("spreads script words the transcript missed between their neighbours", () => {
    const heard = spoken("we love you all so much");
    const words = alignScriptToSpeech("we love you all so very much", heard)!;
    expect(words).toHaveLength(7);
    const very = words[5]!;
    expect(very.t).toBe("very");
    expect(very.s).toBeGreaterThanOrEqual(words[4]!.e - 1e-9);
    expect(very.e).toBeLessThanOrEqual(words[6]!.s + 1e-9);
  });

  it("falls back to what was said when they went off script", () => {
    const heard = spoken("hey everybody hope your holidays are full of pie and naps");
    expect(alignScriptToSpeech("Merry Christmas from the Williams family", heard)).toBeNull();
    const out = captionsForRecording(heard, "Merry Christmas from the Williams family");
    expect(out.usedScript).toBe(false);
    expect(out.captions.map((c) => c.t).join(" ")).toContain("pie and naps");
  });

  it("captions freestyle speech from the transcript", () => {
    const out = captionsForRecording(spoken("Happy birthday Sam. Love you."), "");
    expect(out.usedScript).toBe(false);
    expect(out.captions[0]!.t).toBe("Happy birthday Sam.");
    expect(out.captions[1]!.t).toBe("Love you.");
  });
});
