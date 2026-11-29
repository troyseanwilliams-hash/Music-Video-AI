import { withResourceLease } from "@workspace/db";
import type { SpeechAlignment } from "./narrationCaptions.js";

const API_BASE = "https://api.elevenlabs.io";
const MODEL_ID = "eleven_turbo_v2_5";
export const MIN_SCRIPT_CHARS = 40;
export const MAX_SCRIPT_CHARS = 39_000;
export const MUSIC_CREDITS = 0;
export const NARRATION_CREDITS_PER_1000 = 11;
export const NARRATION_MUSIC_SOURCES = ["none", "generated", "soundtrack", "upload", "suno"] as const;
export type NarrationMusicSource = typeof NARRATION_MUSIC_SOURCES[number];

export function resolveNarrationMusicSource(input: {
  musicSource?: NarrationMusicSource;
  includeMusic?: boolean;
}): NarrationMusicSource {
  return input.musicSource ?? (input.includeMusic === true ? "generated" : "none");
}

export function narrationMusicSurcharge(source: NarrationMusicSource): number {
  return MUSIC_CREDITS;
}

export function narrationUsesExistingMusic(source: NarrationMusicSource): boolean {
  return source === "soundtrack" || source === "upload" || source === "suno";
}

export function isOwnerScopedNarrationMusicPath(objectPath: string, userId: string): boolean {
  const ownerScoped = objectPath.startsWith(`/objects/uploads/${userId}/`)
    || objectPath.startsWith(`/objects/audio/${userId}/`);
  return ownerScoped && /\.(?:mp3|wav|m4a|ogg|aac|flac)$/i.test(objectPath);
}

export const NARRATION_VOICES = [
  { id: "E7olrBbFOdiUavKo8uDz", label: "Warm host — male" },
  { id: "RaWnUBci5FJ5T4uqLGpc", label: "Deep narrator — male" },
  { id: "7we13awk16GJEkpGnycg", label: "Calm narrator — female" },
  { id: "7wLo7aSUZ0MemuoKzScR", label: "Bright host — female" },
  { id: "9CYFpoHSBba0ruotnbC6", label: "Smooth late-night — male" },
  { id: "DCw3GzQBNsdk6GvatOgF", label: "Casual young — male" },
  { id: "X25SoP3Y3FA15EQHy7AZ", label: "Crisp British — female" },
  { id: "Q6w2fb9DypZ5oeNk3R95", label: "Gravelly veteran — male" },
  { id: "n7EhCDLzUbXsnnXcuC5a", label: "Playful quirky — female" },
  { id: "o7l3uDPo9s9vhmimPYUa", label: "Executive authoritative — female" },
  { id: "auq43ws1oslv0tO4BDa7", label: "Adam Stone — smooth deep British, male" },
  { id: "J2FGlQG8Gd7x8uEDt2H8", label: "The Pharaoh — audiobook narrator, male" },
  { id: "QuzlkGvsGTSxjYyGssV4", label: "Jerry B. — warm storyteller, male" },
  { id: "enzbGixeo55iqn1QxbbC", label: "Jon — calm presence, male" },
  { id: "mkrzc6Zmz8alRK0wX5dd", label: "Jason Pike — Australian, male" },
  { id: "l4Coq6695JDX9xtLqXDE", label: "Lauren — empathetic, female" },
  { id: "tQ4MEZFJOzsahSEEZtHK", label: "Ivanna — soft and intimate, female" },
  { id: "hpp4J3VqNfWAUOO0d1Us", label: "Bella — bright professional, female" },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah — mature, reassuring, female" },
  { id: "FGY2WhTYpPnrIDTdsKH5", label: "Laura — quirky enthusiast, female" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", label: "Alice — clear British educator, female" },
  { id: "XrExE9yKIg1WjnnlVkGX", label: "Matilda — knowledgeable, female" },
  { id: "cgSgspJ2msm6clMCkdW9", label: "Jessica — playful, warm, female" },
  { id: "pFZP5JQG7iQjIQuC4Bku", label: "Lily — velvety British, female" },
  { id: "SAz9YHcvj6GT2YYXdXww", label: "River — relaxed, neutral" },
  { id: "CwhRBWXzGAHq8TQ4Fs17", label: "Roger — laid-back, male" },
  { id: "IKne3meq5aSn9XLyUdCD", label: "Charlie — energetic Australian, male" },
  { id: "JBFqnCBsd6RMkjVDRZzb", label: "George — British storyteller, male" },
  { id: "N2lVS1w4EtoT3dr4eOWO", label: "Callum — husky trickster, male" },
  { id: "SOYHLrjzK2X1ezoPC6cr", label: "Harry — fierce, male" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", label: "Liam — social media creator, male" },
  { id: "bIHbv24MWmeRgasZH58o", label: "Will — relaxed optimist, male" },
  { id: "cjVigY5qzO86Huf0OWal", label: "Eric — smooth, trustworthy, male" },
  { id: "iP95p4xoKVk53GoZ742B", label: "Chris — down-to-earth, male" },
  { id: "nPczCjzI2devNBz1zQrb", label: "Brian — deep, comforting, male" },
  { id: "onwK4e9ZLuTAKqWW03F9", label: "Daniel — British broadcaster, male" },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam — firm, male" },
  { id: "pqHfZKP75CvOlQylNhV4", label: "Bill — wise, mature, male" },
] as const;

export function narrationCost(scriptLength: number, includeMusic: boolean | NarrationMusicSource = false): number {
  const narration = Math.max(NARRATION_CREDITS_PER_1000, Math.ceil(scriptLength / 1000) * NARRATION_CREDITS_PER_1000);
  const source = typeof includeMusic === "string"
    ? includeMusic
    : includeMusic ? "generated" : "none";
  return narration + narrationMusicSurcharge(source);
}

export function defaultNarrationVoiceId(): string {
  const configured = process.env.ELEVENLABS_DEFAULT_VOICE_ID;
  if (configured && NARRATION_VOICES.some((voice) => voice.id === configured)) return configured;
  return NARRATION_VOICES[0].id;
}

export function isAllowedNarrationVoice(voiceId: string): boolean {
  return NARRATION_VOICES.some((voice) => voice.id === voiceId);
}

function apiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("Narration service is not configured");
  return key;
}

export class ConclusiveNarrationError extends Error {
  constructor(readonly status: number) {
    super("Narration service rejected the request");
  }
}

// Only documented request-validation/authentication responses prove that the
// provider did not accept work.  In particular, 429 and every 5xx can happen
// after acceptance at an intermediary, so they are deliberately ambiguous.
export function isConclusivePreAcceptanceStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 422;
}

export class AmbiguousNarrationSubmissionError extends Error {
  constructor(readonly status?: number) {
    super("Narration submission outcome is uncertain");
  }
}

async function acceptedAudio(response: Response): Promise<{ buffer: Buffer; requestId: string | null }> {
  if (!response.ok) {
    if (isConclusivePreAcceptanceStatus(response.status)) throw new ConclusiveNarrationError(response.status);
    throw new AmbiguousNarrationSubmissionError(response.status);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("audio/")) throw new Error("Narration service returned an invalid response");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 256) throw new Error("Narration service returned empty audio");
  return { buffer, requestId: response.headers.get("request-id") ?? response.headers.get("x-request-id") };
}

// The with-timestamps endpoint returns the same audio as JSON plus the time of
// every spoken character, which drives auto-timed subtitles. Same price.
async function acceptedSpeech(response: Response): Promise<{ buffer: Buffer; requestId: string | null; alignment: SpeechAlignment | null }> {
  if (!response.ok) {
    if (isConclusivePreAcceptanceStatus(response.status)) throw new ConclusiveNarrationError(response.status);
    throw new AmbiguousNarrationSubmissionError(response.status);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("json")) throw new Error("Narration service returned an invalid response");
  const data = await response.json() as { audio_base64?: string; alignment?: SpeechAlignment | null };
  const buffer = Buffer.from(data.audio_base64 ?? "", "base64");
  if (buffer.length < 256) throw new Error("Narration service returned empty audio");
  const a = data.alignment;
  const alignment = a && Array.isArray(a.characters) && Array.isArray(a.character_start_times_seconds)
    && Array.isArray(a.character_end_times_seconds) ? a : null;
  return { buffer, requestId: response.headers.get("request-id") ?? response.headers.get("x-request-id"), alignment };
}

export async function synthesizeNarration(
  text: string,
  voiceId: string,
  jobId?: string,
): Promise<{ buffer: Buffer; requestId: string | null; alignment: SpeechAlignment | null }> {
  return withResourceLease("elevenlabs", async ({ signal }) => {
    const response = await fetch(
      `${API_BASE}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
        body: JSON.stringify({ text, model_id: MODEL_ID }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
      },
    );
    return acceptedSpeech(response);
  }, { jobId });
}

export async function synthesizeMusic(
  prompt: string,
  jobId?: string,
): Promise<{ buffer: Buffer; requestId: string | null }> {
  return withResourceLease("elevenlabs", async ({ signal }) => {
    const response = await fetch(`${API_BASE}/v1/music?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
      body: JSON.stringify({ prompt, music_length_ms: 300_000, force_instrumental: true }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
    });
    return acceptedAudio(response);
  }, { jobId });
}

const previewCache = new Map<string, Buffer>();
export async function narrationVoicePreview(voiceId: string): Promise<Buffer> {
  const cached = previewCache.get(voiceId);
  if (cached) return cached;
  const result = await synthesizeNarration(
    "Welcome to AIBeatSync. This is a short sample of your narration voice.",
    voiceId,
  );
  previewCache.set(voiceId, result.buffer);
  return result.buffer;
}