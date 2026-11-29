import { useEffect, useRef, useState } from "react";
import { Captions, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VoiceRecorder, type Recording } from "@/components/cards/VoiceRecorder";

export interface CaptionLine { s: number; e: number; t: string }

/** A recorded take: uploaded once, then captioned from what was actually said. */
export interface OwnVoiceTake {
  recording: Recording;
  objectPath: string | null;
  uploadError: string | null;
  captionState: "working" | "ready" | "failed";
  captionError: string | null;
  captions: CaptionLine[];
  captionsOn: boolean;
}

/** The take is ready to put in a card (captions may still be missing if they failed). */
export const takeReady = (t: OwnVoiceTake | null) => !!t?.objectPath && t.captionState !== "working";

const ext = (type: string) => (type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm");

/**
 * Record your own voice: write what you'll say or talk freestyle. Each take is
 * uploaded right away and captioned from the recording itself, so the captions
 * match what you said. Every caption line can be corrected.
 */
export function OwnVoice({ mode, script, maxSec, upload, value, onChange }: {
  mode: "script" | "free";
  script: string;
  maxSec: number;
  upload: (file: File) => Promise<string>;
  value: OwnVoiceTake | null;
  onChange: (t: OwnVoiceTake | null) => void;
}) {
  const latest = useRef<OwnVoiceTake | null>(value);
  latest.current = value;
  const [recording, setRecording] = useState<Recording | null>(value?.recording ?? null);

  const update = (rec: Recording, patch: Partial<OwnVoiceTake>) => {
    const cur = latest.current;
    if (!cur || cur.recording !== rec) return; // a newer take replaced this one
    const next = { ...cur, ...patch };
    latest.current = next;
    onChange(next);
  };

  async function caption(rec: Recording, objectPath: string) {
    update(rec, { captionState: "working", captionError: null });
    try {
      const res = await fetch("/api/holiday/recording-captions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectPath, script: mode === "script" ? script : "" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Captions could not be made.");
      const captions = (Array.isArray(d.captions) ? d.captions : []) as CaptionLine[];
      update(rec, { captionState: captions.length ? "ready" : "failed", captions, captionError: captions.length ? null : "We couldn't hear any words. Check your microphone and record again." });
    } catch (err) {
      update(rec, { captionState: "failed", captionError: err instanceof Error ? err.message : "Captions could not be made." });
    }
  }

  async function take(rec: Recording | null) {
    setRecording(rec);
    if (!rec) { latest.current = null; onChange(null); return; }
    const fresh: OwnVoiceTake = { recording: rec, objectPath: null, uploadError: null, captionState: "working", captionError: null, captions: [], captionsOn: true };
    latest.current = fresh;
    onChange(fresh);
    try {
      const objectPath = await upload(new File([rec.blob], `my-voice.${ext(rec.type)}`, { type: rec.type }));
      update(rec, { objectPath });
      await caption(rec, objectPath);
    } catch (err) {
      update(rec, { captionState: "failed", uploadError: err instanceof Error ? err.message : "Your recording could not be uploaded." });
    }
  }

  useEffect(() => { if (!value) setRecording(null); }, [value]);

  const editLine = (i: number, t: string) => {
    if (!value) return;
    onChange({ ...value, captions: value.captions.map((c, j) => (j === i ? { ...c, t } : c)) });
  };

  return (
    <div className="space-y-3">
      <VoiceRecorder maxSec={maxSec} value={recording} onChange={(r) => void take(r)} script={mode === "script" ? script : undefined} />

      {value && (
        <div className="space-y-2 rounded-md border border-border/60 p-3" data-testid="own-voice-captions">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold"><Captions className="h-3.5 w-3.5" /> Captions</span>
            {value.captionState === "ready" && (
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={value.captionsOn} onChange={(e) => onChange({ ...value, captionsOn: e.target.checked })} data-testid="checkbox-own-voice-captions" />
                Show on the video
              </label>
            )}
          </div>
          {value.uploadError ? (
            <p className="text-xs text-amber-300">{value.uploadError} Record again to retry.</p>
          ) : value.captionState === "working" ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Listening to your recording and writing the captions…</p>
          ) : value.captionState === "failed" ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-amber-300">{value.captionError} You can still make the card without captions.</p>
              {value.objectPath && (
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => void caption(value.recording, value.objectPath!)}>
                  <RefreshCw className="mr-1 h-3 w-3" /> Try again
                </Button>
              )}
            </div>
          ) : (
            <>
              <p className="text-[11px] text-muted-foreground">This is what we heard. Fix any word before you create the card.</p>
              <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                {value.captions.map((c, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-10 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">{c.s.toFixed(1)}s</span>
                    <Input value={c.t} maxLength={120} onChange={(e) => editLine(i, e.target.value)} className="h-8 text-xs" aria-label={`Caption ${i + 1}`} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
