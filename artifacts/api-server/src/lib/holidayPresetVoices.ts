/**
 * Ready-made voices for video cards: every ready-made message (lib/holidayGreetings.ts)
 * is recorded once per theme in a female and a male voice that suit its tone, then
 * shared by every card. The default recording is free; an alternate uses credits.
 * Keep the voices and price in sync with beatvision lib/holidayCards.ts.
 */
import { GREETING_GROUPS, GREETING_LINES, greetingLinesFor, greetingMessage, type GreetingGroup, type GreetingLine } from "./holidayGreetings.js";
import { HOLIDAY_THEME_IDS, HOLIDAY_RECORDED_VOICE_CREDITS, isRecordedVoice, type HolidayTheme } from "./holidayCards.js";

/** The greeting's default recording is included; alternatives remain paid. */
export const HOLIDAY_PRESET_VOICE_CREDITS = 0;
export const HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS = 5;
export const DEFAULT_PRESET_VOICE_KEY = "female" as const;

export type PresetVoiceKey = "female" | "male";
export const PRESET_VOICE_KEYS: PresetVoiceKey[] = ["female", "male"];

/** Playful voices for funny lines, warm ones for sentimental lines (ids from NARRATION_VOICES). */
export const PRESET_VOICES: Record<GreetingGroup, Record<PresetVoiceKey, { id: string; name: string }>> = {
  funny: {
    female: { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica" },
    male: { id: "CwhRBWXzGAHq8TQ4Fs17", name: "Roger" },
  },
  sentimental: {
    female: { id: "l4Coq6695JDX9xtLqXDE", name: "Lauren" },
    male: { id: "QuzlkGvsGTSxjYyGssV4", name: "Jerry" },
  },
  cheeky: {
    female: { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica" },
    male: { id: "CwhRBWXzGAHq8TQ4Fs17", name: "Roger" },
  },
};

export const presetVoicePath = (theme: HolidayTheme, lineId: number, voice: PresetVoiceKey) =>
  `/objects/holiday-voices/${theme}/${lineId}-${voice}.mp3`;
/** Timing and captions saved next to each recording. */
export const presetVoiceMetaPath = (theme: HolidayTheme, lineId: number, voice: PresetVoiceKey) =>
  `/objects/holiday-voices/${theme}/${lineId}-${voice}.json`;

const PRESET_PATH = /^\/objects\/holiday-voices\/([a-z]+)\/(\d+)-(female|male)\.mp3$/;
export function isPresetVoicePath(path: string): boolean {
  const m = PRESET_PATH.exec(path);
  return !!m && !!presetLine(m[1] as HolidayTheme, Number(m[2]));
}

/** Authoritative render surcharge; never trust a client-supplied price or voice key. */
export function holidayCardVoiceCredits(clips: { role?: string; objectPath: string }[], userId: string): number {
  if (clips.some((clip) => isRecordedVoice(clip, userId))) return HOLIDAY_RECORDED_VOICE_CREDITS;
  const presets = clips.filter((clip) => isPresetVoicePath(clip.objectPath));
  // A combination of recordings, or a different recorded voice, is still paid.
  if (presets.length > 1) return HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS;
  if (presets.length === 0) return 0; // Custom AI narration is billed when generated.
  return PRESET_PATH.exec(presets[0].objectPath)?.[3] === DEFAULT_PRESET_VOICE_KEY
    ? HOLIDAY_PRESET_VOICE_CREDITS : HOLIDAY_ALTERNATE_PRESET_VOICE_CREDITS;
}

/** The ready-made line, only when it belongs to this theme. */
export function presetLine(theme: HolidayTheme, lineId: number): GreetingLine | null {
  if (!HOLIDAY_THEME_IDS.includes(theme)) return null;
  const line = GREETING_LINES.find((l) => l.id === lineId);
  if (!line) return null;
  return greetingLinesFor(theme, line.group).some((l) => l.id === lineId) ? line : null;
}

/** What the voice reads: the line, then the theme's greeting. */
export const presetScript = (line: GreetingLine, theme: HolidayTheme) => greetingMessage(line, theme);

/** Every recording there should be, for warming the cache. */
export function allPresets(): { theme: HolidayTheme; line: GreetingLine; voice: PresetVoiceKey }[] {
  const out: { theme: HolidayTheme; line: GreetingLine; voice: PresetVoiceKey }[] = [];
  for (const theme of HOLIDAY_THEME_IDS) {
    for (const { id: group } of GREETING_GROUPS) {
      for (const line of greetingLinesFor(theme, group)) {
        for (const voice of PRESET_VOICE_KEYS) out.push({ theme, line, voice });
      }
    }
  }
  return out;
}
