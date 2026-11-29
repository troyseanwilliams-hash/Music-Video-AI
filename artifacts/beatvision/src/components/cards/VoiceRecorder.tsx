import { useEffect, useRef, useState } from "react";
import { Mic, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface Recording { blob: Blob; sec: number; type: string }

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

/** Length of a recording, read from the audio itself (the timer is the fallback). */
async function measure(blob: Blob, fallback: number): Promise<number> {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    void ctx.close();
    return buf.duration > 0 ? buf.duration : fallback;
  } catch {
    return fallback;
  }
}

/** Records the person's own voice in the browser, with playback and re-record. */
export function VoiceRecorder({ maxSec, value, onChange, script }: {
  maxSec: number; value: Recording | null; onChange: (r: Recording | null) => void; script?: string;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!value) return setUrl(null);
    const u = URL.createObjectURL(value.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [value]);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser can't record audio. Try Chrome, Edge or Safari.");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError("Microphone access was blocked. Allow the microphone for this site and try again.");
      return;
    }
    const mime = pickMime();
    const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      if (timer.current) window.clearInterval(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
      const type = (r.mimeType || mime || "audio/webm").split(";")[0]!;
      const blob = new Blob(chunks, { type });
      const fallback = (Date.now() - startedAt.current) / 1000;
      setRecording(false);
      if (blob.size < 1000) {
        setError("That recording was empty. Check your microphone and try again.");
        return;
      }
      onChange({ blob, sec: await measure(blob, fallback), type });
    };
    rec.current = r;
    onChange(null);
    startedAt.current = Date.now();
    setElapsed(0);
    r.start(250);
    setRecording(true);
    timer.current = window.setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= maxSec) rec.current?.state === "recording" && rec.current.stop();
    }, 200);
  }

  function stop() {
    if (rec.current?.state === "recording") rec.current.stop();
  }

  return (
    <div className="space-y-2 rounded-md border border-border/60 p-3" data-testid="voice-recorder">
      {script?.trim() && (
        <div className="max-h-28 overflow-y-auto rounded bg-muted/40 p-2 text-sm leading-relaxed" data-testid="voice-recorder-script">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Read this aloud</span>
          <p className="mt-1 whitespace-pre-wrap">{script.trim()}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <Button type="button" size="sm" variant="destructive" onClick={stop} data-testid="button-record-stop">
            <Square className="mr-1 h-3.5 w-3.5" /> Stop · {fmt(elapsed)} / {fmt(maxSec)}
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={() => void start()} data-testid="button-record-start">
            {value ? <><RotateCcw className="mr-1 h-3.5 w-3.5" /> Record again</> : <><Mic className="mr-1 h-3.5 w-3.5" /> Start recording</>}
          </Button>
        )}
        {recording && <span className="flex items-center gap-1 text-xs text-red-400"><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> Recording…</span>}
        {value && !recording && <span className="text-xs text-muted-foreground">{fmt(value.sec)} recorded</span>}
      </div>
      {url && !recording && <audio src={url} controls className="h-9 w-full" data-testid="voice-recorder-playback" />}
      {error && <p className="text-xs text-amber-300">{error}</p>}
      <p className="text-[11px] text-muted-foreground">Up to {fmt(maxSec)}. Find a quiet spot and hold your phone or mic a hand's width away.</p>
    </div>
  );
}
