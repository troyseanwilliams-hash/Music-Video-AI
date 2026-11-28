// Image-to-video motion prompts.
//
// Storyboard scenes are planned as *still* prompts for the image model
// ("one cinematic still", character bible, style footnote, ...). When a clip
// is animated from an approved still, the still already fixes the subject,
// wardrobe, setting, lighting and style. Re-sending the full still prompt to
// Kling/Runway re-describes appearance (which invites drift) and tells the
// model to produce "one cinematic still" (which yields stiff clips).
// Runway's image-to-video guide: prompts should focus on motion, and negative
// phrasing is not supported. This module turns a still prompt into a short,
// positive motion prompt that keeps the scene's action and mood.
//
// Keep this file identical in artifacts/api-server and artifacts/worker.

export type MotionPromptInput = {
  stillPrompt: string;
  sceneIndex: number;
  sceneCount: number;
  energy?: number | null;
  usesCharacterReference?: boolean;
};

const MAX_MOTION_PROMPT_LENGTH = 600;

const STATIC_CAMERA_PHRASES = [
  "wide establishing frame",
  "medium environmental frame",
  "intimate close-up",
  "low-angle medium frame",
  "high-angle wide frame",
  "profile composition",
  "over-the-shoulder frame",
  "symmetrical centered frame",
  "foreground-layered frame",
  "silhouette composition",
  "eye-level viewpoint",
  "three-quarter viewpoint",
  "ground-level viewpoint",
  "elevated viewpoint",
  "long-lens viewpoint",
  "wide-lens viewpoint",
];

/** Remove image-only directives from a planned still prompt, keeping the scene's action and mood. */
export function stripStillOnlyDirectives(stillPrompt: string): string {
  let text = stillPrompt;
  // Style footnote appended by scenePromptWithStyleFootnote.
  text = text.replace(/\.?\s*Visual style:[\s\S]*$/i, "");
  // Still-image composition rule (may be truncated by the planner's length cap,
  // so drop everything from it to the end).
  text = text.replace(/,?\s*one cinematic still[\s\S]*$/i, "");
  // Character bible / reference directive: appearance comes from the image.
  text = text.replace(
    /,?\s*recurring character bible:[\s\S]*?(?=,\s*(?:opening|chronological|final) moment\b|$)/i,
    "",
  );
  text = text.replace(
    /,?\s*match the principal character's recognizable [^,]*?attached reference image/gi,
    "",
  );
  // Storyboard progression + composition labels (planning metadata, not motion).
  text = text.replace(
    /,?\s*(?:opening|chronological|final) moment \d+ of \d+;[\s\S]*?(?=,\s*[^,]+ composition\b|$)/i,
    "",
  );
  text = text.replace(/,?\s*[^,]+ composition\b/i, "");
  // Static camera framing/viewpoint words (shotPlan CAMERA_FRAMINGS /
  // CAMERA_VIEWPOINTS) are already baked into the still.
  for (const phrase of STATIC_CAMERA_PHRASES) {
    text = text.replace(new RegExp(`,?\\s*${phrase.replace(/[-]/g, "\\-")}`, "gi"), "");
  }
  return text
    .replace(/\s+/g, " ")
    .replace(/^[\s,;.]+|[\s,;.]+$/g, "")
    .trim();
}

function cameraMove(input: MotionPromptInput): string {
  const energy = input.energy ?? 0.5;
  if (input.sceneIndex === 0) return "slow establishing push-in";
  if (input.sceneCount > 1 && input.sceneIndex === input.sceneCount - 1) return "slow pull-back to close the story";
  if (energy > 0.75) return "dynamic handheld follow with energetic momentum";
  if (energy > 0.5) return "smooth tracking move alongside the action";
  return "gentle slow dolly with steady framing";
}

function subjectMotion(input: MotionPromptInput): string {
  return input.usesCharacterReference
    ? "the character moves naturally and expressively through this moment, keeping the same face, hair and outfit as the first frame"
    : "natural environmental motion: drifting light, moving air, subtle ambient movement in the scene";
}

/** Build a short, positive image-to-video prompt from a planned still prompt. */
export function motionPromptFromStill(input: MotionPromptInput): string {
  const action = stripStillOnlyDirectives(input.stillPrompt);
  const parts = [
    action ? `Action: ${action}` : null,
    `Motion: ${subjectMotion(input)}`,
    `Camera: ${cameraMove(input)}`,
    "Continuous, physically natural motion that begins exactly from the first frame, with consistent lighting and colors throughout",
  ].filter(Boolean) as string[];
  let prompt = parts.join(". ") + ".";
  if (prompt.length > MAX_MOTION_PROMPT_LENGTH) {
    const tail = parts.slice(1).join(". ") + ".";
    const room = Math.max(0, MAX_MOTION_PROMPT_LENGTH - tail.length - 12);
    const trimmedAction = action.slice(0, room).replace(/[\s,;]+\S*$/, "");
    prompt = `${trimmedAction ? `Action: ${trimmedAction}. ` : ""}${tail}`;
  }
  return prompt;
}
