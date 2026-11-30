// Prompt Builder — turns a plain-English description into a polished, ready-to-use
// prompt for the audio (Soundtrack) or video (Generate) engines. Fetch-based, no
// SDK dependency except the Replit AI Integrations Anthropic client (preferred,
// same as lyricsGen.ts), then ANTHROPIC_API_KEY or OPENAI_API_KEY; falls back to a deterministic template so the flow always works.

import { logger } from "./logger.js";
import { shortenCompletePrompt } from "./promptText.js";
import { sanitizeGeneratedMediaPrompt } from "./promptSafety.js";
import { sceneConceptIncludesCharacter } from "./shotPlan.js";
import {
  containsNamedSubject,
  detectNamedSubject,
  fallbackNamedSubjectDescription,
  replaceNamedSubjectWithDescription,
  replaceNamedSubjectWithReference,
} from "./namedSubject.js";
import { CLAUDE_MODEL, temperatureParam, withModelFallback } from "./claudeModel.js";

// ── Shared LLM call ──────────────────────────────────────────────────────────

function anthropicModel(): string {
  return process.env.PROMPT_ANTHROPIC_MODEL ?? process.env.LYRICS_ANTHROPIC_MODEL ?? CLAUDE_MODEL;
}
function openaiModel(): string {
  return process.env.PROMPT_OPENAI_MODEL ?? process.env.LYRICS_OPENAI_MODEL ?? "gpt-4o-mini";
}

// Replit AI Integrations (the same connection lyricsGen.ts uses). Production
// has these set but no ANTHROPIC_API_KEY, which previously left every prompt
// on the deterministic template fallback.
function integrationAnthropicAvailable(): boolean {
  return !!(process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL && process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY);
}

// Scene planning quality is model-sensitive and calls are short; match the
// lyrics default unless PROMPT_ANTHROPIC_MODEL overrides it.
function integrationAnthropicModel(): string {
  return process.env.PROMPT_ANTHROPIC_MODEL ?? process.env.LYRICS_ANTHROPIC_MODEL ?? CLAUDE_MODEL;
}

export function promptProviderAvailable(): "anthropic" | "openai" | "template" {
  if (integrationAnthropicAvailable()) return "anthropic";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "template";
}

// Returns the model's text, or null if no key is set / the call fails.
async function callLLM(system: string, user: string, maxTokens = 700, temperature = 0.9, timeoutMs = 30_000): Promise<{ text: string; source: string } | null> {
  try {
    if (integrationAnthropicAvailable()) {
      // Imported lazily: the client module throws at import time when the
      // integration isn't provisioned (tests, local dev without it).
      const { anthropic: integrationAnthropic } = await import("@workspace/integrations-anthropic-ai");
      const message = await withModelFallback(integrationAnthropicModel(), (model) => integrationAnthropic.messages.create(
        {
          model,
          max_tokens: maxTokens,
          ...temperatureParam(model, Math.min(temperature, 1)),
          system,
          messages: [{ role: "user", content: user }],
        },
        { timeout: timeoutMs },
      ));
      const text = message.content
        .filter((block) => block.type === "text")
        .map((block) => (block as { text: string }).text)
        .join("")
        .trim();
      if (text) return { text, source: "anthropic" };
    } else if (process.env.ANTHROPIC_API_KEY) {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      const res = await withModelFallback(anthropicModel(), async (model) => {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model,
            max_tokens: maxTokens,
            ...temperatureParam(model, temperature),
            system,
            messages: [{ role: "user", content: user }],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!r.ok) throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0, 200)}`);
        return r;
      });
      const data = (await res.json()) as { content?: { text?: string }[] };
      const text = data.content?.map((b) => b.text ?? "").join("").trim();
      if (text) return { text, source: "anthropic" };
    } else if (process.env.OPENAI_API_KEY) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: openaiModel(),
          max_tokens: maxTokens,
          temperature,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (text) return { text, source: "openai" };
    }
  } catch (err) {
    logger.error({ err }, "Prompt Builder LLM call failed — falling back to template");
  }
  return null;
}

// Pull the first {...} JSON object out of an LLM response (handles code fences /
// stray prose around the JSON).
function extractJson<T>(text: string): T | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

// ── Audio (Soundtrack) prompt + style ────────────────────────────────────────

export interface AudioPromptResult {
  prompt: string;
  genre: string;
  mood: string;
  bpm: number | null;
  tags: string[];
  source: string;
}

const AUDIO_SYSTEM = `You are a seasoned music producer writing prompts for an instrumental AI music generator (Stable Audio style).
Given a short description, craft a rich, specific INSTRUMENTAL music prompt (no lyrics, no vocals) plus structured style metadata.

Write the prompt as one flowing sentence (~40–70 words) that layers:
- genre and sub-genre (be specific — "boom-bap lo-fi", "cinematic post-rock", "deep house", not just "hip hop"),
- 2–4 named lead + supporting instruments (e.g. Rhodes, upright bass, brushed drums, analog pads, plucked koto),
- groove / rhythm feel and dynamics (swung, four-on-the-floor, half-time, building),
- production texture and space (tape saturation, vinyl crackle, wide reverb, sidechain, lo-fi hiss),
- mood and setting the music evokes.
Vary your instrument and adjective choices — don't reuse the same stock words every time. Never mention vocals.

Return ONLY valid JSON, no prose, in exactly this shape:
{"prompt":"...","genre":"...","mood":"...","bpm":90,"tags":["tag1","tag2","tag3","tag4"]}
bpm is an integer 60–160 that fits the genre. tags are 3–6 short lowercase descriptors (genre, mood, key instruments, texture).`;

function templateAudio(description: string): AudioPromptResult {
  const d = description.trim() || "calm ambient background";
  return {
    prompt: `Instrumental ${d}, warm evolving pads, gentle rhythm, rich texture, cinematic atmosphere, no vocals`,
    genre: "cinematic",
    mood: "atmospheric",
    bpm: 90,
    tags: ["instrumental", "cinematic", "atmospheric", "ambient"],
    source: "template",
  };
}

export async function generateAudioPrompt(description: string): Promise<AudioPromptResult> {
  const out = await callLLM(AUDIO_SYSTEM, `Description: ${description}`, 500, 1.0);
  if (out) {
    const parsed = extractJson<Partial<AudioPromptResult>>(out.text);
    if (parsed?.prompt) {
      return {
        prompt: String(parsed.prompt).slice(0, 600),
        genre: String(parsed.genre ?? "cinematic"),
        mood: String(parsed.mood ?? "atmospheric"),
        bpm: typeof parsed.bpm === "number" ? Math.max(40, Math.min(200, Math.round(parsed.bpm))) : null,
        tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => String(t)).slice(0, 6) : [],
        source: out.source,
      };
    }
  }
  return templateAudio(description);
}

// ── Video scene prompt ───────────────────────────────────────────────────────

export interface VideoPromptResult {
  prompt: string;
  negativePrompt: string;
  source: string;
}

const DEFAULT_NEGATIVE = "text, watermark, logo, subtitles, distorted face, extra limbs, extra fingers, low quality, blur, jitter, warping";

const VIDEO_SYSTEM = `You are a cinematographer writing prompts for an AI video generator (Kling / Runway).
Given a description, write ONE vivid, cinematic, engine-ready shot prompt. Always begin with the concrete scene subject, action, and setting so the essential scene survives prompt truncation. Put lighting, lens/camera movement, color grade, and film-style descriptors afterward. Keep it under ~90 words, photorealistic-friendly, no lyrics or on-screen text.
Return ONLY valid JSON in exactly this shape:
{"prompt":"...","negativePrompt":"..."}
negativePrompt lists things to avoid (artifacts, text, distortions).`;

export function ensureVideoSceneDetailFirst(
  description: string,
  generatedPrompt: string,
): string {
  const scene = description.trim() || "A lone figure walks through a neon-lit city at night";
  const generated = generatedPrompt.trim();
  if (!generated) return scene;
  if (generated.toLocaleLowerCase().startsWith(scene.toLocaleLowerCase())) {
    return generated;
  }
  return `${scene.replace(/[.!?]+$/, "")}. ${generated}`.slice(0, 1500);
}

function templateVideo(description: string, style?: string): VideoPromptResult {
  const d = description.trim() || "a lone figure walking through a neon-lit city at night";
  const s = style ? ` ${style} style.` : "";
  return {
    prompt: `${d.replace(/[.!?]+$/, "")}. Volumetric lighting, shallow depth of field, slow elegant camera motion, moody color grade, 35mm film grain, photorealistic.${s}`,
    negativePrompt: DEFAULT_NEGATIVE,
    source: "template",
  };
}

export async function generateVideoPrompt(
  description: string,
  opts?: { style?: string; aspectRatio?: string },
): Promise<VideoPromptResult> {
  const extra: string[] = [`Description: ${description}`];
  if (opts?.style) extra.push(`Preferred style: ${opts.style}.`);
  if (opts?.aspectRatio) extra.push(`Aspect ratio: ${opts.aspectRatio}.`);
  const out = await callLLM(VIDEO_SYSTEM, extra.join(" "), 500);
  if (out) {
    const parsed = extractJson<Partial<VideoPromptResult>>(out.text);
    if (parsed?.prompt) {
      return {
        prompt: ensureVideoSceneDetailFirst(description, String(parsed.prompt)),
        negativePrompt: String(parsed.negativePrompt ?? DEFAULT_NEGATIVE).slice(0, 400),
        source: out.source,
      };
    }
  }
  return templateVideo(description, opts?.style);
}

export const MAX_SCENE_SCRIPT_LENGTH = 12_000;
export const MAX_SCENE_BUILDER_SCENES = 20;
export const MAX_SCENE_IMAGE_PROMPT_LENGTH = 420;

export interface SceneBuilderScene {
  number: number;
  title: string;
  imagePrompt: string;
}

export interface SceneBuilderResult {
  mode: "montage" | "narrative";
  scenes: SceneBuilderScene[];
  script: string;
  sceneCount: number;
  hasReferenceImage: boolean;
  source: string;
}

const NARRATIVE_STORY_SYSTEM = `You are a visual story editor. Turn a plain-language premise into one cohesive story script for an AI music video.
Write one natural-language narrative, not numbered scenes, bullets, camera directions, or a shot list.
Preserve a clear beginning, progression, climax, and ending. Keep recurring characters and the world consistent.
Use provider-neutral, family-safe language. Keep the result under 1,800 characters.
Return ONLY valid JSON in exactly this shape:
{"script":"..."}`;

const SCENE_BUILDER_SYSTEM = `You are a visual story editor. Split a generic story into a chronological list of distinct scenes for an AI image generator.
Return ONLY valid JSON in exactly this shape:
{"scenes":[{"title":"short scene title","imagePrompt":"concise image prompt"}]}

Rules:
- Create the requested number of scenes, or 3–12 scenes if no count is provided.
- Every imagePrompt must be 18–35 words, concrete, visual, and self-contained: start with the scene's subject/action and setting, then add lighting, mood, and composition.
- Each imagePrompt must describe one still image, one moment, and one location. Do not write video directions, dialogue, narration, camera movement, captions, or abstract plot summaries.
- Keep every imagePrompt concise enough to combine all numbered scenes into a 12,000-character creative prompt.
- Preserve chronological story progression and make each scene materially different from the previous one.
- Describe the supplied story beat first. Keep any aesthetic or style wording brief and place it at the end as a "style footnote"; never let style replace the scene description.
- Write prompts that are likely to pass standard image and video safety checks. Keep minors fully clothed, supervised, safe, and free of intimate physical contact, danger, distress, weapons, or adult themes.
- Replace nudity or adult intimate material with fully clothed, family-friendly, non-romantic imagery; replace graphic injury, gore, self-harm, or suicide with non-graphic tension, compassionate support, or a safe aftermath.
- Preserve the story's emotional intent when making a safety adjustment, but never include ambiguous sensitive interactions that could cancel downstream image or video generation.
- Use plain provider-neutral language. Do not mention any image or video provider.
- If a reference image will be attached, use it only in scenes whose story beat contains or clearly depicts that character. In those character scenes, do not describe the character's face, hair, clothing, identity, age, or other appearance; write "use the attached reference image for the character" instead.
- Never mention or use the attached reference image in environment-only, object-only, or other scenes where the character does not appear.
- If no reference image will be attached, include only the minimum visible character traits needed for that scene.
- The supplied story beat is authoritative. Never replace its subject, action, location, or cast with a different person, role, or alternate character. Do not add a second person, new named character, or supporting role unless that beat explicitly contains them.
- Environment-only beats must remain environment-only, even if a previous or later scene contains a recurring character.
- Preserve the recurring character's stated gender in every character scene. Never change a woman or girl into a man or boy, or a man or boy into a woman or girl, between scenes.
- When a reference image is attached, preserve the character's gender presentation exactly as shown in that reference.

Return no markdown and no extra keys.`;

function compactSceneText(value: unknown, maxLength: number, fallback: string): string {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return fallback;
  if (normalized.length <= maxLength) return normalized;
  const words = normalized.split(" ");
  let shortened = "";
  for (const word of words) {
    const candidate = shortened ? `${shortened} ${word}` : word;
    if (candidate.length > maxLength) break;
    shortened = candidate;
  }
  return shortened || normalized.slice(0, maxLength).trimEnd();
}

const CHARACTER_MULTIPLICITY_TERMS = /\b(?:two|three|several|multiple|group|crowd|team|couple|family|people|persons|characters|men|women|girls|boys|children|workers|operators|mechanics|searchers)\b/i;

// Role-level checks catch substitutions such as changing a pilot into a
// navigator without rejecting harmless visual wording around the same person.
const CHARACTER_ROLE_GROUPS: Array<[string, RegExp]> = [
  ["pilot", /\b(?:pilot|aviator|flyer|airman|airwoman)\b/i],
  ["navigator", /\bnavigator\b/i],
  ["mechanic", /\bmechanic(?:s)?\b/i],
  ["operator", /\boperator(?:s)?\b/i],
  ["crew", /\bcrew(?:men|members)?\b/i],
  ["searcher", /\b(?:searcher|searchers|search crew|search team)\b/i],
  ["detective", /\bdetective(?:s)?\b/i],
  ["clerk", /\bclerk(?:s)?\b/i],
  ["photographer", /\bphotographer(?:s)?\b/i],
  ["inventor", /\binventor(?:s)?\b/i],
  ["rider", /\brider(?:s)?\b/i],
  ["driver", /\bdriver(?:s)?\b/i],
  ["sailor", /\bsailor(?:s)?\b/i],
  ["captain", /\bcaptain(?:s)?\b/i],
  ["soldier", /\bsoldier(?:s)?\b/i],
  ["doctor", /\bdoctor(?:s)?\b/i],
  ["nurse", /\bnurse(?:s)?\b/i],
  ["teacher", /\bteacher(?:s)?\b/i],
  ["student", /\bstudent(?:s)?\b/i],
];

function characterRoleGroups(value: string): Set<string> {
  return new Set(
    CHARACTER_ROLE_GROUPS
      .filter(([, pattern]) => pattern.test(value))
      .map(([group]) => group),
  );
}

function hasExplicitCharacterConflict(sourceBeat: string, generatedPrompt: string): boolean {
  const sourceHasFemale = /\b(?:female|woman|girl|mother|daughter|sister|wife|heroine|she|her)\b/i.test(sourceBeat);
  const sourceHasMale = /\b(?:male|man|boy|father|son|brother|husband|hero|he|him|his)\b/i.test(sourceBeat);
  const generatedHasFemale = /\b(?:female|woman|girl|mother|daughter|sister|wife|heroine|she|her)\b/i.test(generatedPrompt);
  const generatedHasMale = /\b(?:male|man|boy|father|son|brother|husband|hero|he|him|his)\b/i.test(generatedPrompt);
  if (sourceHasFemale && !sourceHasMale && generatedHasMale && !generatedHasFemale) return true;
  if (sourceHasMale && !sourceHasFemale && generatedHasFemale && !generatedHasMale) return true;

  const sourceRoles = characterRoleGroups(sourceBeat);
  const generatedRoles = characterRoleGroups(generatedPrompt);
  if (generatedRoles.size > 0 && sourceRoles.size === 0) return true;
  if ([...generatedRoles].some((role) => !sourceRoles.has(role))) return true;

  if (
    CHARACTER_MULTIPLICITY_TERMS.test(generatedPrompt)
    && !CHARACTER_MULTIPLICITY_TERMS.test(sourceBeat)
  ) {
    return true;
  }

  // New multi-word proper names are strong evidence that the model invented
  // another person. Named-subject replacement runs before this comparison.
  const properNames = (value: string): string[] =>
    value.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g) ?? [];
  const sourceNames = new Set(properNames(sourceBeat).map((name) => name.toLocaleLowerCase()));
  return properNames(generatedPrompt)
    .some((name) => !sourceNames.has(name.toLocaleLowerCase()));
}

export function generatedPromptRespectsStoryBeat(
  sourceBeat: string,
  generatedPrompt: string,
): boolean {
  if (!generatedPrompt.trim()) return false;
  if (!sceneConceptIncludesCharacter(sourceBeat)) return false;
  return !hasExplicitCharacterConflict(sourceBeat, generatedPrompt);
}

function recommendedSceneCount(story: string): number {
  const words = story.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3, Math.min(12, Math.round(words / 45) || 3));
}

function splitStoryIntoBeats(story: string, sceneCount: number): string[] {
  const sentences = story
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const parts = sentences.length > 0 ? sentences : [story.trim()];
  return Array.from({ length: sceneCount }, (_, index) => {
    const from = Math.floor((index * parts.length) / sceneCount);
    const to = Math.max(from + 1, Math.floor(((index + 1) * parts.length) / sceneCount));
    return parts.slice(from, to).join(" ") || parts[Math.min(index, parts.length - 1)]!;
  });
}

function sceneScript(scenes: SceneBuilderScene[]): string {
  return scenes.map((scene, index) => `${index + 1}. ${scene.imagePrompt}`).join("\n");
}

export function normalizeSceneBuilderScenes(
  rawScenes: unknown,
  story: string,
  sceneCount: number,
  hasReferenceImage: boolean,
): SceneBuilderScene[] {
  const sourceScenes = Array.isArray(rawScenes) ? rawScenes : [];
  const beats = splitStoryIntoBeats(story, sceneCount);
  const namedSubject = detectNamedSubject(story);
  const maxPromptLength = Math.min(
    MAX_SCENE_IMAGE_PROMPT_LENGTH,
    Math.floor((MAX_SCENE_SCRIPT_LENGTH - sceneCount * 8) / sceneCount),
  );

  return Array.from({ length: sceneCount }, (_, index) => {
    const raw = sourceScenes[index];
    const record = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const sourceBeat = beats[index]!;
    const usesCharacterReference =
      hasReferenceImage
      && (
        containsNamedSubject(sourceBeat, namedSubject)
        || sceneConceptIncludesCharacter(sourceBeat)
      );
    const beat = hasReferenceImage
      ? replaceNamedSubjectWithReference(sourceBeat, namedSubject)
      : replaceNamedSubjectWithDescription(sourceBeat, namedSubject);
    const fallbackPrompt = usesCharacterReference
      ? `${beat}, use the attached reference image for the character, clear cinematic still composition, style footnote: cinematic`
      : `${beat}, clear subject and setting, expressive lighting and mood, style footnote: cinematic`;
    const generatedPromptWithPossibleReference = shortenCompletePrompt(
      String(record.imagePrompt ?? ""),
      maxPromptLength,
      shortenCompletePrompt(fallbackPrompt, maxPromptLength),
    );
    const generatedPromptWithoutName = replaceNamedSubjectWithReference(
      generatedPromptWithPossibleReference,
      namedSubject,
    );
    const generatedPromptWithoutNameOrReference = hasReferenceImage
      ? generatedPromptWithoutName
      : replaceNamedSubjectWithDescription(generatedPromptWithPossibleReference, namedSubject);
    const cleanedGeneratedPrompt = usesCharacterReference
      ? generatedPromptWithoutNameOrReference
      : generatedPromptWithoutNameOrReference
          .replace(/\b(?:use|match|refer to)\s+the attached reference image[^,.;]*[,.;]?\s*/gi, "")
          .replace(/\s+/g, " ")
          .trim();
    const generatedPrompt = generatedPromptRespectsStoryBeat(
      sourceBeat,
      cleanedGeneratedPrompt,
    )
      ? shortenCompletePrompt(
          `${beat}, ${cleanedGeneratedPrompt}`,
          maxPromptLength,
          fallbackPrompt,
        )
      : fallbackPrompt;
    const unsanitizedImagePrompt = usesCharacterReference && !/attached reference image/i.test(generatedPrompt)
      ? shortenCompletePrompt(
          `Use the attached reference image for the character, ${generatedPrompt}`,
          maxPromptLength,
          fallbackPrompt,
        )
      : generatedPrompt || shortenCompletePrompt(fallbackPrompt, maxPromptLength);
    const imagePrompt = shortenCompletePrompt(
      sanitizeGeneratedMediaPrompt(unsanitizedImagePrompt).prompt,
      maxPromptLength,
      sanitizeGeneratedMediaPrompt(fallbackPrompt).prompt,
    );
    const title = compactSceneText(record.title, 70, `Scene ${index + 1}`);
    return { number: index + 1, title, imagePrompt };
  });
}

function buildFallbackScenePlan(story: string, sceneCount: number, hasReferenceImage: boolean): SceneBuilderResult {
  const scenes = normalizeSceneBuilderScenes([], story, sceneCount, hasReferenceImage);
  return {
    mode: "montage",
    scenes,
    script: sceneScript(scenes),
    sceneCount,
    hasReferenceImage,
    source: "template",
  };
}

async function buildNarrativeStory(story: string): Promise<SceneBuilderResult> {
  const out = await callLLM(
    NARRATIVE_STORY_SYSTEM,
    `Premise:\n${story}`,
    700,
    0.65,
  );
  const parsed = out ? extractJson<{ script?: unknown }>(out.text) : null;
  const fallback = compactSceneText(story, 1_800, "A cohesive visual story unfolds from beginning to end.");
  const script = shortenCompletePrompt(
    sanitizeGeneratedMediaPrompt(String(parsed?.script ?? fallback)).prompt,
    1_800,
    fallback,
  );
  return {
    mode: "narrative",
    scenes: [],
    script,
    sceneCount: 0,
    hasReferenceImage: false,
    source: out?.source ?? "template",
  };
}

export async function buildScenePlan(input: {
  story: string;
  sceneCount?: number;
  hasReferenceImage?: boolean;
  mode?: "montage" | "narrative";
}): Promise<SceneBuilderResult> {
  const story = input.story.trim();
  if (input.mode === "narrative") return buildNarrativeStory(story);
  const sceneCount = Math.max(
    2,
    Math.min(MAX_SCENE_BUILDER_SCENES, Math.round(input.sceneCount ?? recommendedSceneCount(story))),
  );
  const hasReferenceImage = Boolean(input.hasReferenceImage);
  const out = await callLLM(
    SCENE_BUILDER_SYSTEM,
    [
      `Requested scene count: ${input.sceneCount ? sceneCount : "recommend an appropriate count"}.`,
      `Reference image will be attached: ${hasReferenceImage ? "yes" : "no"}.`,
      `Story:\n${story}`,
    ].join("\n"),
    Math.min(1800, 100 + sceneCount * 80),
    0.5,
  );
  const parsed = out ? extractJson<{ scenes?: unknown }>(out.text) : null;
  const scenes = normalizeSceneBuilderScenes(parsed?.scenes, story, sceneCount, hasReferenceImage);
  const script = sceneScript(scenes);
  if (!script || script.length > MAX_SCENE_SCRIPT_LENGTH) {
    return buildFallbackScenePlan(story, sceneCount, hasReferenceImage);
  }
  return {
    mode: "montage",
    scenes,
    script,
    sceneCount,
    hasReferenceImage,
    source: out?.source ?? "template",
  };
}

export interface SubjectReplacementResult {
  script: string;
  characterDescription: string;
  source: string;
}

const SUBJECT_REPLACEMENT_SYSTEM = `You create concise provider-safe visual descriptions for named people or characters in image and video prompts.
Return ONLY valid JSON in exactly this shape:
{"characterDescription":"..."}
The description must be 12–40 words, describe observable appearance, clothing, era, and demeanor, and be usable as a direct replacement inside a visual scene script.
Do not include the supplied name, pronouns that refer back to it, commentary, or claims about an exact likeness. Prefer historically grounded visual traits when the subject is a historical figure.`;

function fallbackCharacterDescription(namedSubject: string): string {
  return fallbackNamedSubjectDescription(namedSubject);
}

function removeSubjectName(value: string, namedSubject: string): string {
  return value
    .replace(new RegExp(namedSubject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function replaceNamedSubjectInScript(
  script: string,
  namedSubject: string,
): Promise<SubjectReplacementResult> {
  const fallback = fallbackCharacterDescription(namedSubject);
  const out = await callLLM(
    SUBJECT_REPLACEMENT_SYSTEM,
    `Named subject: ${namedSubject}\nOriginal script for visual context:\n${script}`,
    220,
    0.4,
  );
  const parsed = out ? extractJson<{ characterDescription?: unknown }>(out.text) : null;
  const modelDescription = typeof parsed?.characterDescription === "string"
    ? removeSubjectName(parsed.characterDescription, namedSubject)
    : "";
  const characterDescription =
    modelDescription.length >= 20 && modelDescription.length <= 320
      ? modelDescription
      : fallback;

  return {
    script: script.replace(
      new RegExp(namedSubject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
      characterDescription,
    ),
    characterDescription,
    source: out?.source ?? "template",
  };
}


// ---------------------------------------------------------------------------
// Timed scene writer: turns a short idea ("a 3 minute movie about a sick dog")
// into one distinct scene per video segment, in story order.

const TIMED_SCENES_SYSTEM = `You are a screenwriter and storyboard artist for short AI-generated videos.
You receive a story idea, the total video length and a numbered list of time segments. Write the story so it fills the whole running time, with one scene per segment.
Return ONLY valid JSON in exactly this shape:
{"scenes":[{"title":"short scene title","imagePrompt":"what this segment shows"}]}

Rules:
- Return exactly the requested number of scenes, in order, one for each segment.
- Build a real story arc across the segments: opening and setup, rising action, a turning point, climax and resolution. Pace it to the running time.
- Every scene must show something new: a different moment, action, setting, angle or emotional beat. Never repeat or paraphrase the story idea as a scene.
- Each imagePrompt is concrete and visual: the subject and what they are doing, the setting, then lighting, mood and composition, in one location. For segments of about 10 seconds or less, write 25-45 words describing one moment.
- Segments longer than about 12 seconds need more direction: write 45-80 words describing a short continuous sequence in that one location, how it starts, what changes, and where it ends, plus the camera move (for example a slow push in or a pan), so the whole segment has purposeful motion.
- Keep recurring characters consistent: give the main character the same short visible description in every scene they appear in (for example "a scruffy golden retriever with a red collar").
- When segments list the song part and energy, pace the story to the music: build up through verses and quiet parts, put the biggest, most dramatic moments on high-energy parts such as the chorus or drop, and use calmer, more intimate scenes for low-energy parts, intros and outros.
- When a segment lists what is sung, show imagery that reflects those words, literally or as a visual metaphor, while keeping the story continuous. Never write the lyrics on screen.
- No dialogue, captions, on-screen text, camera brand names or provider names.
- Keep it safe for standard image and video checks: no gore, nudity, weapons used on people or self-harm; show illness, sadness or danger with gentle, non-graphic imagery. Keep minors fully clothed, supervised and safe.
- If a reference image will be attached, write "use the attached reference image for the character" in scenes where the main character appears, instead of describing their face, hair or clothing.

Return no markdown and no extra keys.`;

export interface TimedScene {
  title: string;
  imagePrompt: string;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** Finds a length written in the idea, e.g. "3 minutes", "90 seconds", "2 min". */
export function parseRequestedLengthSeconds(text: string): number | null {
  const m = /\b(\d+(?:\.\d+)?)\s*-?\s*(minutes?|mins?|seconds?|secs?)\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(/^m/i.test(m[2]!) ? n * 60 : n);
}

type TimedSegment = { startTime: number; duration: number; section?: string; energy?: string; sung?: string };
type TimedScenesInput = {
  story: string;
  segments: TimedSegment[];
  hasReferenceImage?: boolean;
  style?: string;
  song?: { bpm?: number | null; mood?: string | null };
};

/** Scenes per writer call: long songs are written in batches that continue the story. */
const TIMED_SCENE_BATCH = 10;

export async function writeTimedScenes(input: TimedScenesInput): Promise<{ scenes: TimedScene[]; source: string } | null> {
  const count = input.segments.length;
  if (count < 1) return null;
  if (count <= TIMED_SCENE_BATCH + 2) return writeTimedSceneBatch(input, 0, count, []);
  // Full-length songs: write ~10 scenes at a time, each batch continuing from
  // the scenes already written, so every segment gets its own real scene.
  const batches = Math.ceil(count / TIMED_SCENE_BATCH);
  const size = Math.ceil(count / batches);
  const all: TimedScene[] = [];
  let source = "";
  for (let start = 0; start < count; start += size) {
    const end = Math.min(count, start + size);
    // One retry: a single bad reply shouldn't drop the whole script.
    const part = await writeTimedSceneBatch(input, start, end, all)
      ?? await writeTimedSceneBatch(input, start, end, all);
    if (!part) return null;
    all.push(...part.scenes);
    source = part.source;
  }
  if (new Set(all.map((sc) => sc.imagePrompt.toLowerCase())).size < Math.ceil(count * 0.8)) {
    logger.warn({ count }, "Timed scene batches repeated scenes");
    return null;
  }
  return { scenes: all, source };
}

async function writeTimedSceneBatch(
  input: TimedScenesInput,
  from: number,
  to: number,
  previous: TimedScene[],
): Promise<{ scenes: TimedScene[]; source: string } | null> {
  const total = input.segments.reduce((sum, seg) => Math.max(sum, seg.startTime + seg.duration), 0);
  const totalCount = input.segments.length;
  const segments = input.segments.slice(from, to);
  const count = segments.length;
  const partial = from > 0 || to < totalCount;
  const segmentList = segments
    .map((seg, i) => [
      `${from + i + 1}. ${clock(seg.startTime)}-${clock(seg.startTime + seg.duration)}`,
      seg.section ? `song part: ${seg.section}` : null,
      seg.energy ? `${seg.energy} energy` : null,
      seg.sung ? `sung: "${seg.sung}"` : null,
    ].filter(Boolean).join(" · "))
    .join("\n");
  const songLine = input.song && (input.song.bpm || input.song.mood)
    ? `Music: ${[input.song.mood ? `${input.song.mood} mood` : null, input.song.bpm ? `${Math.round(input.song.bpm)} BPM` : null].filter(Boolean).join(", ")}.`
    : null;
  const out = await callLLM(
    TIMED_SCENES_SYSTEM,
    [
      `Story idea:\n${input.story.trim()}`,
      `Total length: ${clock(total)} (${Math.round(total)} seconds).`,
      `Visual style: ${input.style || "cinematic"}.`,
      ...(songLine ? [songLine] : []),
      `Reference image will be attached: ${input.hasReferenceImage ? "yes" : "no"}.`,
      ...(partial ? [
        `The full video has ${totalCount} scenes. You are writing scenes ${from + 1}-${to} of ${totalCount} (${to <= totalCount / 3 ? "the beginning" : from >= (totalCount * 2) / 3 ? "the ending" : "the middle"} of the story). Keep the whole story arc in mind and pace this part to fit where it sits.`,
        ...(previous.length ? [`Scenes already written (continue from here, keep characters consistent, do not repeat them):\n${previous.map((sc, i) => `${i + 1}. ${sc.title}`).join("\n")}\nLast scene: ${previous[previous.length - 1]!.imagePrompt}`] : []),
      ] : []),
      `Write exactly ${count} scenes for these segments:\n${segmentList}`,
      ...(partial ? [`Return only these ${count} new scenes (${from + 1}-${to}), not the scenes already written.`] : []),
    ].join("\n\n"),
    // Room for the whole video: some replies write every scene, not just this batch.
    Math.min(8000, 400 + (partial ? totalCount : count) * 150),
    0.8,
    90_000,
  );
  const parsed = out ? extractJson<{ scenes?: unknown }>(out.text) : null;
  let raw = Array.isArray(parsed?.scenes) ? parsed!.scenes : [];
  // Some replies write the earlier (or all) scenes too: keep this batch's ones.
  if (partial && raw.length > count && raw.length >= to) raw = raw.slice(from, to);
  if (raw.length < count) {
    logger.warn({ from, to, got: raw.length, replyChars: out?.text.length ?? 0, parsed: Boolean(parsed) }, "Timed scene batch returned too few scenes");
    return null;
  }
  const longScenes = input.segments.some((seg) => seg.duration > 12);
  const maxPrompt = Math.max(120, Math.min(longScenes ? 600 : 420, Math.floor((MAX_SCENE_SCRIPT_LENGTH - totalCount * 8) / totalCount)));
  const scenes = raw.slice(0, count).map((item, i) => {
    const rec = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const imagePrompt = compactSceneText(rec.imagePrompt, maxPrompt, "").replace(/\n/g, " ");
    return { title: compactSceneText(rec.title, 60, `Scene ${from + i + 1}`), imagePrompt };
  });
  if (scenes.some((sc) => sc.imagePrompt.length < 20)) {
    logger.warn({ from, to }, "Timed scene batch had an empty scene");
    return null;
  }
  // Reject output that just repeats one scene.
  if (new Set(scenes.map((sc) => sc.imagePrompt.toLowerCase())).size < Math.ceil(count * 0.8)) {
    logger.warn({ from, to }, "Timed scene batch repeated one scene");
    return null;
  }
  return { scenes, source: out!.source };
}

// ---------------------------------------------------------------------------
// Image pack writer: turns one description into N different still images that
// belong to the same set, instead of N copies of the same prompt.

const IMAGE_SET_SYSTEM = `You plan a set of still images for an AI image generator.
You receive a description and the number of images wanted. Return ONLY valid JSON in exactly this shape:
{"series":"one short sentence with the shared look and recurring subjects","scenes":["image 1 prompt","image 2 prompt"]}

Rules:
- Return exactly the requested number of scenes.
- Cover everything the description asks for. When it lists several moments, activities or places, give each its own image; when it describes one subject, show it in clearly different moments, actions, settings or angles.
- Each scene is 20-40 words: the subject and what they are doing, the setting, then lighting, mood and composition. One moment and one location per image.
- Keep recurring people, animals and places consistent: use the same short visible description in every image they appear in. Never swap in a different person or drop the main subject unless the description asks for it.
- No text, captions, logos or provider names in the images.
- Keep it safe for standard image checks: no nudity, gore or self-harm; keep minors fully clothed, supervised and safe.
- If a reference image will be attached, write "use the attached reference image for the character" in images where the main character appears, instead of describing their face, hair or clothing.

Return no markdown and no extra keys.`;

export async function writeImageSetScenes(input: {
  prompt: string;
  imageCount: number;
  hasReferenceImage?: boolean;
  style?: string | null;
}): Promise<{ series: string; scenes: string[] } | null> {
  const count = Math.max(1, Math.min(30, Math.round(input.imageCount)));
  const out = await callLLM(
    IMAGE_SET_SYSTEM,
    [
      `Description:\n${input.prompt.trim()}`,
      `Visual style: ${input.style || "cinematic"}.`,
      `Reference image will be attached: ${input.hasReferenceImage ? "yes" : "no"}.`,
      `Number of images: ${count}.`,
    ].join("\n\n"),
    Math.min(6000, 250 + count * 90),
    0.7,
    60_000,
  );
  const parsed = out ? extractJson<{ series?: unknown; scenes?: unknown }>(out.text) : null;
  const raw = Array.isArray(parsed?.scenes) ? parsed!.scenes : [];
  if (raw.length < count) return null;
  const maxPrompt = Math.max(120, Math.min(360, Math.floor((MAX_SCENE_SCRIPT_LENGTH - 700 - count * 8) / count)));
  const scenes = raw.slice(0, count).map((item) =>
    compactSceneText(typeof item === "string" ? item : (item as { prompt?: unknown })?.prompt, maxPrompt, ""));
  if (scenes.some((sc) => sc.length < 15)) return null;
  if (new Set(scenes.map((sc) => sc.toLowerCase())).size < count) return null;
  const series = compactSceneText(parsed?.series, 400, "");
  return { series, scenes };
}
