// Captions for a voice the customer recorded themselves (holiday cards).
// AssemblyAI transcribes the recording with word timings. When the customer
// wrote what they planned to say and mostly stuck to it, the captions use
// their own words (names spelled their way) on the recorded timing; when they
// went off script or spoke freestyle, the captions show what they said.
import { withResourceLease } from "@workspace/db";
import { wordsToCaptions, type NarrationCaption } from "./narrationCaptions.js";

const AAI_BASE = "https://api.assemblyai.com/v2";
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface TimedWord { t: string; s: number; e: number }

/** Script words are used when at least this share of the spoken words match them in order. */
export const SCRIPT_MATCH_MIN = 0.6;
const MAX_WORDS = 600;

export function recordingCaptionsAvailable(): boolean {
  return !!process.env.ASSEMBLYAI_API_KEY;
}

const norm = (w: string) => w.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Puts the customer's script words on the spoken timing. Words are matched in
 * order (longest common subsequence); script words between two matches share
 * the time between them. Returns null when too little of the speech matches,
 * so the caller falls back to the transcript.
 */
export function alignScriptToSpeech(script: string, spoken: TimedWord[]): TimedWord[] | null {
  const tokens = script.split(/\s+/).filter((t) => norm(t)).slice(0, MAX_WORDS);
  const heard = spoken.slice(0, MAX_WORDS);
  if (!tokens.length || !heard.length) return null;
  const a = tokens.map(norm);
  const b = heard.map((w) => norm(w.t));
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const matchOf: (number | null)[] = new Array(n).fill(null);
  let matched = 0;
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j]) { matchOf[i] = j; matched++; i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  if (matched / m < SCRIPT_MATCH_MIN || matched / n < SCRIPT_MATCH_MIN) return null;

  const start = heard[0]!.s;
  const end = heard[m - 1]!.e;
  const out: TimedWord[] = [];
  let i = 0;
  while (i < n) {
    const j = matchOf[i];
    if (j != null) { out.push({ t: tokens[i]!, s: heard[j]!.s, e: heard[j]!.e }); i++; continue; }
    // A run of unmatched script words: spread them between the neighbours.
    let k = i;
    while (k < n && matchOf[k] == null) k++;
    const from = out.length ? out[out.length - 1]!.e : start;
    const to = k < n ? heard[matchOf[k]!]!.s : end;
    const span = Math.max(0.05 * (k - i), to - from);
    const step = span / (k - i);
    for (let x = i; x < k; x++) out.push({ t: tokens[x]!, s: from + step * (x - i), e: from + step * (x - i + 1) });
    i = k;
  }
  return out;
}

/** Captions from the transcript, preferring the script's wording when it was followed. */
export function captionsForRecording(spoken: TimedWord[], script?: string | null): { captions: NarrationCaption[]; usedScript: boolean } {
  const aligned = script?.trim() ? alignScriptToSpeech(script, spoken) : null;
  return { captions: wordsToCaptions(aligned ?? spoken), usedScript: !!aligned };
}

/** Transcribes a short recording (signed URL) into timed words, in seconds. */
export async function transcribeRecording(audioUrl: string): Promise<TimedWord[]> {
  const key = process.env.ASSEMBLYAI_API_KEY;
  if (!key) throw new Error("Captions are not available right now.");
  const submit = await withResourceLease("assemblyai_submission", ({ signal }) => fetch(`${AAI_BASE}/transcript`, {
    method: "POST",
    headers: { authorization: key, "content-type": "application/json" },
    body: JSON.stringify({ audio_url: audioUrl, speech_models: ["universal-2"], punctuate: true, format_text: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  }));
  if (!submit.ok) throw new Error(`AssemblyAI submit ${submit.status}`);
  const id = ((await submit.json()) as { id?: string }).id;
  if (!id) throw new Error("AssemblyAI returned no transcript id");
  type Result = { status?: string; error?: string; words?: { text: string; start: number; end: number }[] };
  // Recordings are 90 seconds at most; this usually takes 5–20 seconds.
  for (let i = 0; i < 60; i++) {
    await delay(i < 5 ? 1500 : 2500);
    const res = await fetch(`${AAI_BASE}/transcript/${id}`, { headers: { authorization: key }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) continue;
    const data = (await res.json()) as Result;
    if (data.status === "error") throw new Error(`AssemblyAI: ${data.error ?? "transcription failed"}`);
    if (data.status === "completed") {
      return (data.words ?? []).map((w) => ({ t: w.text, s: w.start / 1000, e: w.end / 1000 }));
    }
  }
  throw new Error("Captions took too long");
}
