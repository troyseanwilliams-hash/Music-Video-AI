import { describe, expect, it } from "vitest";
import { planShots } from "./shotPlan.js";
import { motionPromptFromStill, stripStillOnlyDirectives } from "./motionPrompt.js";

const plan = planShots({
  prompt:
    "1. A young woman in a red raincoat waits alone at a rainy bus stop at night.\n" +
    "2. She boards an empty neon-lit bus, staring out the window.\n" +
    "3. The bus drives through a glowing city as she smiles at a memory.",
  style: "cinematic",
  character: "none",
  generationMode: "narrative",
  requestedDuration: "30",
  analysis: { durationSeconds: 30, bpm: 90, mood: "melancholic", sections: [] },
  aiProvider: "kling",
} as Parameters<typeof planShots>[0]);

describe("motionPromptFromStill", () => {
  it("drops still-only and appearance directives from planned prompts", () => {
    for (const shot of plan.shots) {
      const motion = motionPromptFromStill({
        stillPrompt: shot.prompt,
        sceneIndex: shot.index,
        sceneCount: plan.shots.length,
        energy: shot.energy,
        usesCharacterReference: shot.usesCharacterReference,
      });
      expect(motion).not.toMatch(/cinematic still/i);
      expect(motion).not.toMatch(/do not|never /i);
      expect(motion).not.toMatch(/character bible|identity anchor/i);
      expect(motion).not.toMatch(/Visual style:/);
      expect(motion).not.toMatch(/moment \d+ of \d+/);
      expect(motion).not.toMatch(/viewpoint|establishing frame/);
      expect(motion).toMatch(/^Action: /);
      expect(motion).toMatch(/Camera: /);
      expect(motion.length).toBeLessThanOrEqual(600);
    }
  });

  it("keeps the scene's action text so the storyline is followed", () => {
    const motion = motionPromptFromStill({
      stillPrompt: plan.shots[1]!.prompt,
      sceneIndex: 1,
      sceneCount: plan.shots.length,
    });
    expect(motion).toContain("boards an empty neon-lit bus");
  });

  it("uses establishing and closing camera moves for the first and last scenes", () => {
    const first = motionPromptFromStill({ stillPrompt: "A lighthouse at dawn", sceneIndex: 0, sceneCount: 3 });
    const last = motionPromptFromStill({ stillPrompt: "A lighthouse at dusk", sceneIndex: 2, sceneCount: 3 });
    expect(first).toContain("establishing push-in");
    expect(last).toContain("pull-back");
  });

  it("leaves user-written prompts without planner markers intact", () => {
    expect(stripStillOnlyDirectives("A drummer pounds a neon kit, sparks flying")).toBe(
      "A drummer pounds a neon kit, sparks flying",
    );
  });

  it("caps very long action text", () => {
    const motion = motionPromptFromStill({ stillPrompt: "word ".repeat(400), sceneIndex: 1, sceneCount: 3 });
    expect(motion.length).toBeLessThanOrEqual(600);
    expect(motion).toContain("Camera: ");
  });
});
