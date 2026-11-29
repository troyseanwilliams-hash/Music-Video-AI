import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Auto-timed subtitles for AI narration. ElevenLabs returns the start and end
 * time of every character it speaks; we group those into short caption lines
 * and burn them into Creator Studio exports. Keep in sync with the copy in
 * artifacts/worker and with the preview in beatvision components/montage/captions.ts.
 */

/** One caption line, in seconds from the start of the narration audio. */
export interface NarrationCaption { s: number; e: number; t: string }

export interface SpeechAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Short lines read well on phones and fit one line in both 9:16 and 16:9. */
export const CAPTION_MAX_CHARS = 30;
export const CAPTION_MAX_SEC = 2.6;
export const MAX_CAPTIONS = 1500;
export const MAX_CAPTION_TEXT = 120;

const round = (v: number) => Math.round(v * 100) / 100;

/** Groups ElevenLabs character timings into caption lines. */
export function alignmentToCaptions(alignment: SpeechAlignment | null | undefined): NarrationCaption[] {
  if (!alignment) return [];
  const chars = alignment.characters ?? [];
  const starts = alignment.character_start_times_seconds ?? [];
  const ends = alignment.character_end_times_seconds ?? [];
  const words: { t: string; s: number; e: number }[] = [];
  let word: { t: string; s: number; e: number } | null = null;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? "";
    const s = Number(starts[i]);
    const e = Number(ends[i]);
    if (/\s/.test(ch)) {
      if (word) words.push(word);
      word = null;
      continue;
    }
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    if (!word) word = { t: ch, s, e };
    else { word.t += ch; word.e = e; }
  }
  if (word) words.push(word);
  return wordsToCaptions(words);
}

/** Groups timed words (seconds) into short caption lines. */
export function wordsToCaptions(words: { t: string; s: number; e: number }[]): NarrationCaption[] {
  const out: NarrationCaption[] = [];
  let cue: { t: string; s: number; e: number } | null = null;
  const flush = () => {
    if (cue && cue.t.trim()) out.push({ s: round(cue.s), e: round(Math.max(cue.e, cue.s + 0.2)), t: cue.t.slice(0, MAX_CAPTION_TEXT) });
    cue = null;
  };
  for (const w of words) {
    if (cue) {
      const longer = cue.t.length + 1 + w.t.length > CAPTION_MAX_CHARS;
      const slower = w.e - cue.s > CAPTION_MAX_SEC;
      if (longer || slower) flush();
    }
    if (!cue) cue = { t: w.t, s: w.s, e: w.e };
    else { cue.t += " " + w.t; cue.e = w.e; }
    // End a line at the end of a sentence, or at a comma once it is half full.
    const c = cue as { t: string; s: number; e: number };
    if (/[.!?…]["')\]]?$/.test(w.t) || (/[,;:]$/.test(w.t) && c.t.length >= CAPTION_MAX_CHARS / 2)) flush();
    if (out.length >= MAX_CAPTIONS) break;
  }
  flush();
  return out.slice(0, MAX_CAPTIONS);
}

export interface CaptionedClip {
  startSec: number; durationSec: number; trimStart: number;
  captions?: NarrationCaption[]; captionsOn?: boolean;
}
export interface CaptionCue { start: number; end: number; text: string }

/**
 * Timeline cues for every clip with subtitles switched on. Captions follow the
 * clip: moving it moves them, and trimming it hides the trimmed-away lines.
 * Each line stays up until the next one (up to half a second) so it doesn't flicker.
 */
export function clipCaptionCues(clips: CaptionedClip[], totalSec: number): CaptionCue[] {
  const cues: CaptionCue[] = [];
  for (const clip of clips) {
    if (!clip.captionsOn || !clip.captions?.length) continue;
    const offset = clip.startSec - clip.trimStart;
    const windowEnd = Math.min(totalSec, clip.startSec + clip.durationSec);
    const list = [...clip.captions].sort((a, b) => a.s - b.s);
    list.forEach((c, i) => {
      const next = list[i + 1];
      const hold = next ? Math.min(next.s, c.e + 0.5) : c.e + 0.5;
      const start = Math.max(clip.startSec, c.s + offset);
      const end = Math.min(windowEnd, Math.max(c.e, hold) + offset);
      if (end - start >= 0.05 && c.t.trim()) cues.push({ start: round(start), end: round(end), text: c.t.trim() });
    });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/** Font size and distance from the bottom edge, in pixels. Matches the preview. */
export function captionLayout(W: number, H: number): { px: number; bottom: number } {
  const px = Math.max(12, Math.round(Math.min(H * 0.045, W * 0.055)));
  const bottom = Math.round(H * (H > W ? 0.14 : 0.08));
  return { px, bottom };
}

const escapePath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");

/** ffmpeg filter for one batch of cues, reading text from files (no escaping issues). */
export function captionFilter(cues: CaptionCue[], files: string[], W: number, H: number): string {
  const { px, bottom } = captionLayout(W, H);
  const pad = Math.round(px * 0.3);
  return cues.map((cue, i) =>
    `drawtext=textfile='${escapePath(files[i]!)}':expansion=none:fontcolor=white:fontsize=${px}:` +
    `box=1:boxcolor=black@0.55:boxborderw=${pad}:x=(w-text_w)/2:y=h-text_h-${bottom}:` +
    `enable='between(t,${cue.start.toFixed(2)},${cue.end.toFixed(2)})'`,
  ).join(",");
}

/** Cues per ffmpeg pass, keeping each filter well under the OS argument size limit. */
export const CAPTIONS_PER_PASS = 250;

/** Burns subtitles into the video. Audio is copied untouched. */
export async function renderCaptions(options: {
  current: string; dir: string; width: number; height: number; cues: CaptionCue[];
  run: (args: string[]) => Promise<void>;
}): Promise<string> {
  const { dir, width: W, height: H, cues, run } = options;
  let current = options.current;
  for (let from = 0, pass = 0; from < cues.length; from += CAPTIONS_PER_PASS, pass++) {
    const batch = cues.slice(from, from + CAPTIONS_PER_PASS);
    const files: string[] = [];
    for (const [i, cue] of batch.entries()) {
      const file = join(dir, `caption-${pass}-${i}.txt`);
      await writeFile(file, cue.text);
      files.push(file);
    }
    const output = join(dir, `with-captions-${pass}.mp4`);
    await run([
      "-y", "-i", current, "-vf", captionFilter(batch, files, W, H),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
      "-c:a", "copy", "-movflags", "+faststart", output,
    ]);
    current = output;
  }
  return current;
}
