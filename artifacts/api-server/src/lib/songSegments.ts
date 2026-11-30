import { buildTimedLines } from "./lyricTiming.js";

export interface SegmentNote { section?: string; energy?: string; sung?: string }

const energyWord = (e: number) => (e < 0.35 ? "low" : e < 0.65 ? "medium" : "high");

/**
 * Per-segment song notes for the scene writer: which part of the song plays
 * (from audio analysis), how intense it is, and the lyric lines sung during it
 * (timed LRC, or plain lyrics spread evenly across the song).
 */
export function songSegmentNotes(
  segments: { startTime: number; duration: number }[],
  opts: { sections?: unknown; lyrics?: string; songDuration?: number },
): { segments: SegmentNote[]; usedSections: boolean; usedLyrics: boolean } {
  const sections = Array.isArray(opts.sections)
    ? (opts.sections as Record<string, unknown>[]).filter((s) =>
        typeof s?.startTime === "number" && typeof s?.endTime === "number")
    : [];
  const lyrics = opts.lyrics?.trim() ?? "";
  const lines = lyrics ? buildTimedLines(lyrics, Math.max(1, opts.songDuration ?? 0)) : [];
  const out = segments.map((seg) => {
    const mid = seg.startTime + seg.duration / 2;
    const section = sections.find((s) => (s.startTime as number) <= mid && mid < (s.endTime as number))
      ?? sections[sections.length - 1];
    const note: SegmentNote = {};
    if (section) {
      if (typeof section.label === "string" && section.label.trim()) note.section = section.label.trim().slice(0, 30);
      if (typeof section.energy === "number" && Number.isFinite(section.energy)) note.energy = energyWord(section.energy);
    }
    const end = seg.startTime + seg.duration;
    const sung = lines
      .filter((l) => l.start < end && l.end > seg.startTime)
      .map((l) => l.text.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(" / ");
    if (sung) note.sung = sung.length > 180 ? `${sung.slice(0, 177)}...` : sung;
    return note;
  });
  return {
    segments: out,
    usedSections: out.some((n) => n.section || n.energy),
    usedLyrics: out.some((n) => n.sung),
  };
}
