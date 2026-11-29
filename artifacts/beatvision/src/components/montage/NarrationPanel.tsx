import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mic, Pause, Play, Square, Upload, Wand2 } from "lucide-react";
import { storageUrl } from "./overlayTypes";
import {
  audioClipId, DEFAULT_VOICE_CLIP_VOLUME, MAX_AUDIO_CLIPS, MIN_AUDIO_CLIP_SEC, probeAudioDuration, type AudioClip,
} from "./audioClipTypes";
import { normalizeCaptions, type NarrationCaption } from "./captions";

// Mirrors api-server lib/narration.ts (MIN/MAX_SCRIPT_CHARS, 11 credits per 1,000 characters, minimum 11).
export const MIN_NARRATION_CHARS = 40;
export const MAX_NARRATION_CHARS = 39_000;
export function narrationCredits(chars: number): number {
  return Math.max(11, Math.ceil(chars / 1000) * 11);
}

/** Strips codec parameters ("audio/webm;codecs=opus" -> "audio/webm") so uploads match the allowed types. */
export function baseAudioMime(mime: string): string {
  return mime.split(";")[0]!.trim().toLowerCase() || "audio/webm";
}

/** Typical narration pace (about 150 words a minute). Used only for the on-screen estimate. */
export const WORDS_PER_SECOND = 2.5;
export function estimateSpeechSec(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round((words / WORDS_PER_SECOND) * 10) / 10;
}

/** "duck" lowers the other audio under the narration; "override" mutes it. */
export type NarrationMix = "duck" | "override";

/**
 * Places a narration clip at startSec. It plays for its natural length, capped
 * by an optional requested length and by the end of the timeline.
 */
export function makeVoiceClip(
  name: string, objectPath: string, sourceSec: number, startAtSec: number, totalSec: number,
  options: { maxSec?: number; mix?: NarrationMix; captions?: NarrationCaption[]; captionsOn?: boolean } = {},
): { clip: AudioClip; trimmed: boolean } {
  const total = Math.max(0, totalSec);
  const startSec = Math.round(Math.max(0, Math.min(startAtSec, Math.max(0, total - MIN_AUDIO_CLIP_SEC))) * 100) / 100;
  const room = Math.max(0, total - startSec);
  const limit = options.maxSec && options.maxSec > 0 ? Math.min(room, options.maxSec) : room;
  const durationSec = Math.max(MIN_AUDIO_CLIP_SEC, Math.round(Math.min(sourceSec, limit) * 100) / 100);
  return {
    clip: {
      id: audioClipId(),
      name: name.slice(0, 120) || "Narration",
      objectPath,
      startSec,
      durationSec,
      trimStart: 0,
      volume: DEFAULT_VOICE_CLIP_VOLUME,
      // Override narration behaves like a music clip: everything else is muted.
      ...(options.mix === "override" ? {} : { role: "voice" as const }),
      ...(options.captions?.length ? { captions: options.captions, captionsOn: options.captionsOn === true } : {}),
    },
    trimmed: sourceSec > limit + 0.05,
  };
}

interface Voice { id: string; label: string; previewPath: string; isDefault?: boolean }
type Busy = null | "generating" | "recording" | "uploading";

export function NarrationPanel({
  clips, setClips, setSelectedId, playheadSec, totalDuration, uploadFile, onSourceDuration, defaultVoiceId, onSaveDefaultVoice,
  subtitlesAllowed = false,
}: {
  /** Auto subtitles: Starter, Pro and Studio plans. */
  subtitlesAllowed?: boolean;
  /** The creator's saved narrator voice (brand kit). */
  defaultVoiceId?: string | null;
  onSaveDefaultVoice?: (voiceId: string) => Promise<void>;
  clips: AudioClip[];
  setClips: Dispatch<SetStateAction<AudioClip[]>>;
  setSelectedId: (id: string | null) => void;
  playheadSec: number;
  totalDuration: number;
  uploadFile: (file: File) => Promise<string>;
  onSourceDuration: (objectPath: string, sec: number) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [script, setScript] = useState("");
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voiceId, setVoiceId] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [siteDefaultVoice, setSiteDefaultVoice] = useState("");
  // Prefer the creator's saved voice once both it and the voice list are known.
  useEffect(() => {
    if (defaultVoiceId && voices.some((v) => v.id === defaultVoiceId) && (!voiceId || voiceId === siteDefaultVoice)) setVoiceId(defaultVoiceId);
  }, [defaultVoiceId, voices, siteDefaultVoice]); // eslint-disable-line react-hooks/exhaustive-deps
  const [startText, setStartText] = useState("");
  const [lengthText, setLengthText] = useState("");
  const [mix, setMix] = useState<NarrationMix>("duck");
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const playheadRef = useRef(playheadSec);
  playheadRef.current = playheadSec;
  // Settings are read when the audio is ready, which can be a while after the click.
  const startAtRef = useRef<number | null>(null);
  const maxSecRef = useRef<number | undefined>(undefined);
  const mixRef = useRef<NarrationMix>("duck");
  const [addSubtitles, setAddSubtitles] = useState(true);
  const subtitlesRef = useRef(true);
  subtitlesRef.current = addSubtitles;

  useEffect(() => {
    alive.current = true;
    fetch("/api/narrations/voices", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { voices: Voice[]; defaultVoiceId: string } | null) => {
        if (!alive.current || !data) return;
        setVoices(data.voices);
        setVoiceId((v) => v || data.defaultVoiceId);
        setSiteDefaultVoice(data.defaultVoiceId);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      previewRef.current?.pause();
      recorderRef.current?.state === "recording" && recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (busy !== "recording") return;
    const started = Date.now();
    const t = window.setInterval(() => setRecordSec(Math.floor((Date.now() - started) / 1000)), 250);
    return () => window.clearInterval(t);
  }, [busy]);

  const noTimeline = !(totalDuration > 0);
  const atLimit = clips.length >= MAX_AUDIO_CLIPS;
  const chars = script.trim().length;
  const speechSec = estimateSpeechSec(script);
  const startNum = Number(startText);
  const lengthNum = Number(lengthText);
  const startAt = startText.trim() !== "" && Number.isFinite(startNum) && startNum >= 0 ? startNum : null;
  const maxSec = lengthText.trim() !== "" && Number.isFinite(lengthNum) && lengthNum > 0 ? lengthNum : undefined;
  const tooLong = !!maxSec && speechSec > maxSec * 1.05;
  const scriptOk = chars >= MIN_NARRATION_CHARS && chars <= MAX_NARRATION_CHARS;

  async function addVoice(name: string, objectPath: string, captions?: NarrationCaption[]) {
    const sec = await probeAudioDuration(storageUrl(objectPath));
    if (!alive.current) return;
    if (!sec) {
      toast({ title: "Narration not added", description: "The audio could not be read. Try again.", variant: "destructive" });
      return;
    }
    onSourceDuration(objectPath, sec);
    const { clip, trimmed } = makeVoiceClip(name, objectPath, sec, startAtRef.current ?? playheadRef.current, totalDuration, {
      maxSec: maxSecRef.current, mix: mixRef.current, captions, captionsOn: subtitlesAllowed && subtitlesRef.current,
    });
    setClips((prev) => (prev.length >= MAX_AUDIO_CLIPS ? prev : [...prev, clip]));
    setSelectedId(clip.id);
    const behaviour = clip.role === "voice" ? "Other audio is lowered while it plays." : "Other audio is muted while it plays.";
    toast({
      title: "Narration added to the timeline",
      description: trimmed
        ? `It runs ${sec.toFixed(1)}s, so it was cut to ${clip.durationSec.toFixed(1)}s. Shorten the text or allow more time to hear all of it. ${behaviour}`
        : `Starts at ${clip.startSec.toFixed(1)}s and runs ${clip.durationSec.toFixed(1)}s. ${behaviour}`,
    });
  }

  function togglePreview() {
    const voice = voices.find((v) => v.id === voiceId);
    if (!voice) return;
    if (previewing) {
      previewRef.current?.pause();
      setPreviewing(false);
      return;
    }
    previewRef.current?.pause();
    const audio = new Audio(voice.previewPath);
    previewRef.current = audio;
    audio.onended = () => setPreviewing(false);
    audio.onerror = () => {
      setPreviewing(false);
      toast({ title: "Voice sample unavailable", description: "Try another voice or try again shortly.", variant: "destructive" });
    };
    setPreviewing(true);
    void audio.play().catch(() => setPreviewing(false));
  }

  function captureSettings() {
    startAtRef.current = startAt;
    maxSecRef.current = maxSec;
    mixRef.current = mix;
  }

  async function generate() {
    if (!scriptOk || busy) return;
    captureSettings();
    setBusy("generating");
    setProgress(0);
    try {
      const key = `studio-${crypto.randomUUID()}`;
      const res = await fetch("/api/narrations", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ script: script.trim(), voiceId: voiceId || undefined, title: script.trim().slice(0, 60) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const needsPlan = data?.code === "SUBSCRIPTION_REQUIRED" || data?.code === "INSUFFICIENT_CREDITS";
        toast({
          title: needsPlan ? "More credits needed" : "Narration not started",
          description: data?.error || "Please try again.",
          variant: "destructive",
        });
        return;
      }
      void queryClient.invalidateQueries();
      let narration = data.narration as { id: string; status: string; progressPercent?: number; error?: string | null; title?: string; result?: { audioObjectPath: string; captions?: unknown } };
      const deadline = Date.now() + 10 * 60_000;
      while (alive.current && narration.status !== "ready" && narration.status !== "failed" && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const poll = await fetch(`/api/narrations/${narration.id}`, { credentials: "include" });
        if (poll.ok) {
          narration = (await poll.json()).narration;
          setProgress(narration.progressPercent ?? 0);
        }
      }
      if (!alive.current) return;
      if (narration.status !== "ready" || !narration.result?.audioObjectPath) {
        toast({
          title: "Narration failed",
          description: narration.error || "It took too long. Any credits for a failed narration are refunded.",
          variant: "destructive",
        });
        return;
      }
      await addVoice(`Narration: ${narration.title || script.trim().slice(0, 40)}`, narration.result.audioObjectPath, normalizeCaptions(narration.result.captions));
    } catch {
      toast({ title: "Narration failed", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  async function startRecording() {
    if (busy) return;
    captureSettings();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast({ title: "Recording isn't supported here", description: "Use a current version of Chrome, Edge, Firefox or Safari, or upload a voiceover file.", variant: "destructive" });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (!alive.current) return;
        const type = baseAudioMime(recorder.mimeType);
        const ext = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm";
        const file = new File(chunks, `voiceover-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.${ext}`, { type });
        if (file.size < 1000) {
          setBusy(null);
          toast({ title: "Nothing recorded", description: "Check that your microphone is on, then try again.", variant: "destructive" });
          return;
        }
        await uploadVoice(file, "Voiceover");
      };
      recorder.start(1000);
      setRecordSec(0);
      setBusy("recording");
    } catch {
      toast({ title: "Microphone blocked", description: "Allow microphone access in your browser, then try again.", variant: "destructive" });
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") {
      setBusy("uploading");
      recorderRef.current.stop();
    }
  }

  async function uploadVoice(file: File, label: string) {
    setBusy("uploading");
    try {
      const objectPath = await uploadFile(file);
      if (!alive.current) return;
      await addVoice(`${label}: ${file.name}`.slice(0, 120), objectPath);
    } catch (err) {
      toast({ title: "Voiceover not added", description: err instanceof Error ? err.message : "Upload failed", variant: "destructive" });
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  return (
    <section className="rounded-xl border border-border/60 bg-secondary/20 p-4" data-testid="panel-narration">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Mic className="h-4 w-4 text-primary" /> Narration &amp; voiceover
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Choose when narration starts and how long it runs. While it plays, your video's sound and the soundtrack are lowered or muted, in the preview and the export.
      </p>
      {noTimeline && (
        <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200" data-testid="text-narration-needs-media">
          Add clips or images in Media first. Narration is timed against your timeline.
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="group-narration-placement">
        <label className="text-[11px] text-muted-foreground">
          Start at (s)
          <input
            type="number" inputMode="decimal" min={0} step={0.1}
            value={startText}
            placeholder={playheadSec.toFixed(1)}
            onChange={(e) => setStartText(e.target.value)}
            className="mt-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-xs tabular-nums"
            data-testid="input-narration-start"
          />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Length (s)
          <input
            type="number" inputMode="decimal" min={0.5} step={0.5}
            value={lengthText}
            placeholder="Full"
            onChange={(e) => setLengthText(e.target.value)}
            className="mt-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-xs tabular-nums"
            data-testid="input-narration-length"
          />
        </label>
        <label className="col-span-2 text-[11px] text-muted-foreground sm:col-span-1">
          While it plays
          <select
            value={mix}
            onChange={(e) => setMix(e.target.value as NarrationMix)}
            className="mt-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-xs"
            data-testid="select-narration-mix"
          >
            <option value="duck">Lower other audio</option>
            <option value="override">Mute other audio</option>
          </select>
        </label>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Leave Start blank to use the playhead and Length blank to play the whole narration.</p>

      <div className="mt-4 space-y-2">
        <label htmlFor="narration-script" className="text-xs font-medium">Write narration with an AI voice</label>
        <Textarea
          id="narration-script"
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder="Type or paste what the narrator should say…"
          rows={5}
          maxLength={MAX_NARRATION_CHARS}
          disabled={busy === "generating"}
          data-testid="input-narration-script"
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Narrator voice"
            value={voiceId}
            onChange={(e) => { previewRef.current?.pause(); setPreviewing(false); setVoiceId(e.target.value); }}
            className="h-9 min-w-[12rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-sm"
            data-testid="select-narration-voice"
          >
            {voices.length === 0 && <option value="">Loading voices…</option>}
            {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <Button type="button" size="sm" variant="outline" onClick={togglePreview} disabled={!voiceId} data-testid="button-preview-voice">
            {previewing ? <Pause className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />} {previewing ? "Stop" : "Hear voice"}
          </Button>
          {onSaveDefaultVoice && voiceId && voiceId !== defaultVoiceId && (
            <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs"
              onClick={() => void onSaveDefaultVoice(voiceId)
                .then(() => toast({ title: "Default voice saved to your brand kit" }))
                .catch((err: unknown) => toast({ title: "Voice not saved", description: err instanceof Error ? err.message : "Try again.", variant: "destructive" }))}
              data-testid="button-save-default-voice">
              Make my default
            </Button>
          )}
        </div>
        <label className="flex items-center gap-2 text-xs" data-testid="label-narration-subtitles">
          <input
            type="checkbox"
            checked={subtitlesAllowed && addSubtitles}
            disabled={!subtitlesAllowed}
            onChange={(e) => setAddSubtitles(e.target.checked)}
            data-testid="checkbox-narration-subtitles"
          />
          {subtitlesAllowed
            ? "Add subtitles timed to the voice"
            : "Auto subtitles come with the Starter, Pro and Studio plans"}
        </label>
        {tooLong && chars >= MIN_NARRATION_CHARS && (
          <p className="text-[11px] text-amber-300" data-testid="text-narration-too-long">
            This text takes about {speechSec}s to read, longer than the {maxSec}s you set. It will be cut off. Shorten the text or increase the length.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="text-narration-cost">
            {chars < MIN_NARRATION_CHARS
              ? `${chars}/${MIN_NARRATION_CHARS} characters minimum`
              : `About ${speechSec}s spoken · ${narrationCredits(chars)} credits`}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => void generate()}
            disabled={!scriptOk || !!busy || noTimeline || atLimit}
            data-testid="button-generate-narration"
          >
            {busy === "generating"
              ? <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Creating… {progress > 0 ? `${progress}%` : ""}</>
              : <><Wand2 className="mr-1 h-3.5 w-3.5" /> Add narration</>}
          </Button>
        </div>
      </div>

      <div className="mt-5 border-t border-border/40 pt-4">
        <div className="text-xs font-medium">Use your own voice</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {busy === "recording" ? (
            <Button type="button" size="sm" variant="destructive" onClick={stopRecording} data-testid="button-stop-recording">
              <Square className="mr-1 h-3.5 w-3.5" /> Stop · {Math.floor(recordSec / 60)}:{String(recordSec % 60).padStart(2, "0")}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => void startRecording()} disabled={!!busy || noTimeline || atLimit} data-testid="button-record-voiceover">
              <Mic className="mr-1 h-3.5 w-3.5" /> Record voiceover
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={!!busy || noTimeline || atLimit} data-testid="button-upload-voiceover">
            {busy === "uploading" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1 h-3.5 w-3.5" />} Upload voiceover
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (!file.type.startsWith("audio/")) {
                toast({ title: "Not an audio file", description: `"${file.name}" is not a sound file.`, variant: "destructive" });
                return;
              }
              captureSettings();
              void uploadVoice(file, "Voiceover");
            }}
            data-testid="input-voiceover-file"
          />
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Recording and uploading are free. AI narration uses credits. <Link href="/pricing" className="underline">See pricing</Link>.
        </p>
      </div>
    </section>
  );
}
