// Auto-timed narration subtitles: preview and timing. Mirrors api-server
// lib/narrationCaptions.ts (clipCaptionCues, captionLayout) so the preview
// matches the export.

export interface NarrationCaption { s: number; e: number; t: string }

interface CaptionedClip {
  startSec: number; durationSec: number; trimStart: number;
  captions?: NarrationCaption[]; captionsOn?: boolean;
}
export interface CaptionCue { start: number; end: number; text: string }

const round = (v: number) => Math.round(v * 100) / 100;

export function normalizeCaptions(raw: unknown): NarrationCaption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: NarrationCaption[] = [];
  for (const c of raw.slice(0, 1500)) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    if (typeof o.s !== "number" || typeof o.e !== "number" || typeof o.t !== "string") continue;
    if (!Number.isFinite(o.s) || !Number.isFinite(o.e) || o.s < 0 || o.e < 0 || o.s > 1800 || o.e > 1800 || !o.t.trim()) continue;
    out.push({ s: o.s, e: o.e, t: o.t.slice(0, 120) });
  }
  return out.length ? out : undefined;
}

const lrcTime = (sec: number) => {
  const s = Math.max(0, sec);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};

/**
 * Timed lyric lines ([mm:ss.xx] text) for the story video's subtitle burn, so
 * each line appears as the narrator says it.
 */
export function captionsToLrc(captions: NarrationCaption[] | undefined): string {
  return (normalizeCaptions(captions) ?? [])
    .sort((a, b) => a.s - b.s)
    .map((c) => `[${lrcTime(c.s)}]${c.t.replace(/[\r\n]+/g, " ").trim()}`)
    .join("\n");
}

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

export function captionAt(cues: CaptionCue[], t: number): string | null {
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i]!;
    if (c.start <= t && t < c.end) return c.text;
  }
  return null;
}

/** The subtitle line showing at the playhead. Sized in container units like the export. */
export function CaptionPreview({ clips, totalSec, timeSec, portrait }: {
  clips: CaptionedClip[]; totalSec: number; timeSec: number; portrait: boolean;
}) {
  const text = captionAt(clipCaptionCues(clips, totalSec), timeSec);
  if (!text) return null;
  return (
    <span
      style={{
        position: "absolute", left: "50%", transform: "translateX(-50%)",
        bottom: portrait ? "14cqh" : "8cqh",
        fontSize: "min(4.5cqh, 5.5cqw)", lineHeight: 1.15, padding: "0.3em 0.45em",
        color: "white", background: "rgba(0,0,0,0.55)", whiteSpace: "nowrap",
        fontFamily: "system-ui, sans-serif", pointerEvents: "none", zIndex: 31,
      }}
      data-testid="preview-caption"
    >
      {text}
    </span>
  );
}
