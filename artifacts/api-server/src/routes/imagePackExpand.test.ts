import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/promptBuilder.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/promptBuilder.js")>()),
  writeImageSetScenes: vi.fn(async ({ imageCount }: { imageCount: number }) => ({
    series: "A family of four in red sweaters at home at Christmas.",
    scenes: Array.from({ length: imageCount }, (_, i) =>
      `The family of four in red sweaters, distinct moment number ${i + 1}, cozy home, warm light`),
  })),
}));

const { buildImagePackPlan, expandImagePackPrompt } = await import("./image-assets.js");

describe("expandImagePackPrompt", () => {
  it("turns one description into different numbered scenes", async () => {
    const prompt = await expandImagePackPrompt({
      prompt: "A family celebrating Christmas at home",
      imageCount: 3,
      hasCharacterReference: false,
    });
    expect(prompt.split("\n")).toHaveLength(4);
    expect(prompt).toContain("1. The family of four");
    expect(prompt).toContain("3. The family of four");
    const scenes = buildImagePackPlan({ prompt, imageCount: 3, hasCharacterReference: false });
    expect(new Set(scenes.map((s) => s.prompt)).size).toBe(3);
  });

  it("leaves single images and numbered scripts alone", async () => {
    expect(await expandImagePackPrompt({ prompt: "A dog", imageCount: 1, hasCharacterReference: false })).toBe("A dog");
    const numbered = "1. A dog runs\n2. A dog sleeps";
    expect(await expandImagePackPrompt({ prompt: numbered, imageCount: 2, hasCharacterReference: false })).toBe(numbered);
  });
});
