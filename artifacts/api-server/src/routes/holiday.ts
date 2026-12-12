// Holiday video cards: plan status and the shared theme music.
import { Router } from "express";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, jobsTable, lockActiveCredits, usersTable, videosTable } from "@workspace/db";
import { canUseBrandKit } from "../lib/paidCreditEntitlement.js";
import { HOLIDAY_THEMES, HOLIDAY_THEME_IDS, holidayMusicPath, HOLIDAY_CARD_CREDITS, type HolidayTheme } from "../lib/holidayCards.js";
import { synthesizeMusic, synthesizeNarration } from "../lib/narration.js";
import { WELCOME_CREDITS } from "../lib/welcomeOffer.js";
import { alignmentToCaptions, type NarrationCaption } from "../lib/narrationCaptions.js";
import {
  allPresets, HOLIDAY_PRESET_VOICE_CREDITS, PRESET_VOICE_KEYS, PRESET_VOICES, presetLine, presetScript,
  presetVoiceMetaPath, presetVoicePath, type PresetVoiceKey,
} from "../lib/holidayPresetVoices.js";
import { ObjectStorageService } from "../lib/objectStorage.js";
import { randomUUID } from "node:crypto";
import { cardWatchUrl, sendCardEmail } from "../lib/cardEmail.js";
import { captionsForRecording, recordingCaptionsAvailable, transcribeRecording } from "../lib/recordingCaptions.js";

const router = Router();
const storage = new ObjectStorageService();

/** Holiday cards this account has made (failed renders don't count). */
export async function holidayCardsMade(userId: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(jobsTable).where(and(
    eq(jobsTable.userId, userId),
    ne(jobsTable.status, "failed"),
    sql`${jobsTable.manifest}->>'holidayCard' IS NOT NULL`,
  ));
  return Number(row?.n ?? 0);
}

router.get("/holiday/status", async (req, res) => {
  // Visitors can build a card before signing up; their first card is free.
  if (!req.isAuthenticated()) {
    return void res.json({
      paid: false, made: 0, firstFree: true, cardCredits: 0, nextCardCredits: HOLIDAY_CARD_CREDITS,
      creditsRemaining: WELCOME_CREDITS, signedIn: false,
      themes: HOLIDAY_THEME_IDS.map((id) => ({ id, label: HOLIDAY_THEMES[id].label, locked: false })),
    });
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  const paid = await canUseBrandKit(db, user);
  const made = await holidayCardsMade(req.user.id);
  // Active balance (expired welcome credits are cleared by the lock).
  const credits = await db.transaction(async (tx) => (await lockActiveCredits(tx, req.user.id))?.creditsRemaining ?? 0);
  res.json({
    paid,
    made,
    firstFree: !paid && made === 0,
    cardCredits: paid || made === 0 ? 0 : HOLIDAY_CARD_CREDITS,
    nextCardCredits: paid ? 0 : HOLIDAY_CARD_CREDITS,
    creditsRemaining: credits,
    themes: HOLIDAY_THEME_IDS.map((id) => ({ id, label: HOLIDAY_THEMES[id].label, locked: false })),
  });
});

// Theme music is made once per theme and shared by every card.
const pending = new Map<HolidayTheme, Promise<string>>();
async function ensureThemeMusic(theme: HolidayTheme): Promise<string> {
  const path = holidayMusicPath(theme);
  if (await storage.objectExists(path)) return path;
  let job = pending.get(theme);
  if (!job) {
    job = (async () => {
      // synthesizeMusic holds the shared ElevenLabs lease itself.
      const music = await synthesizeMusic(HOLIDAY_THEMES[theme].music);
      return storage.uploadHolidayMusic(theme, music.buffer);
    })().finally(() => pending.delete(theme));
    pending.set(theme, job);
  }
  return job;
}

router.post("/holiday/music/:theme", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
  const theme = req.params.theme as HolidayTheme;
  if (!HOLIDAY_THEME_IDS.includes(theme)) return void res.status(404).json({ error: "Unknown theme." });
  try {
    res.json({ objectPath: await ensureThemeMusic(theme) });
  } catch (error) {
    req.log.error({ error, theme }, "Holiday music failed");
    res.status(503).json({ error: "Holiday music is busy right now. Please try again in a minute." });
  }
});

// Ready-made voices: each ready-made message is recorded once per theme and
// voice, then shared by every card (see lib/holidayPresetVoices.ts).
interface PresetVoice { objectPath: string; sec: number; captions: NarrationCaption[] }
const presetPending = new Map<string, Promise<PresetVoice>>();
const isAdminEmail = (email?: string | null) =>
  !!(process.env.ADMIN_EMAIL && email && email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase());

async function ensurePresetVoice(theme: HolidayTheme, lineId: number, voice: PresetVoiceKey, opts: { record?: boolean } = {}): Promise<PresetVoice> {
  const line = presetLine(theme, lineId);
  if (!line) throw new Error("Unknown ready-made message");
  const objectPath = presetVoicePath(theme, lineId, voice);
  const metaPath = presetVoiceMetaPath(theme, lineId, voice);
  if (await storage.objectExists(metaPath)) {
    const meta = JSON.parse((await storage.downloadObjectBuffer(metaPath)).toString("utf8")) as Omit<PresetVoice, "objectPath">;
    return { objectPath, sec: meta.sec, captions: meta.captions ?? [] };
  }
  if (opts.record === false) throw new PresetNotRecorded();
  const key = `${theme}/${lineId}-${voice}`;
  let job = presetPending.get(key);
  if (!job) {
    job = (async () => {
      const speech = await synthesizeNarration(presetScript(line, theme), PRESET_VOICES[line.recordingGroup ?? line.group][voice].id);
      const ends = speech.alignment?.character_end_times_seconds ?? [];
      const sec = Math.round((ends.length ? Math.max(...ends) : 0) * 100) / 100;
      if (!sec) throw new Error("Ready-made voice came back without timing");
      const captions = alignmentToCaptions(speech.alignment);
      await storage.uploadHolidayVoice(`${key}.mp3`, speech.buffer, "audio/mpeg");
      // The timing file is written last: it marks the recording as finished.
      await storage.uploadHolidayVoice(`${key}.json`, Buffer.from(JSON.stringify({ sec, captions })), "application/json");
      return { objectPath, sec, captions };
    })().finally(() => presetPending.delete(key));
    presetPending.set(key, job);
  }
  return job;
}

router.get("/holiday/preset-voices", (_req, res) => {
  res.json({
    credits: HOLIDAY_PRESET_VOICE_CREDITS,
    voices: Object.fromEntries(Object.entries(PRESET_VOICES).map(([group, v]) => [group,
      PRESET_VOICE_KEYS.map((key) => ({ key, name: v[key].name }))])),
  });
});

class PresetNotRecorded extends Error {}

// Visitors may play recordings that already exist; only signed-in accounts
// can cause a new one to be recorded.
router.post("/holiday/preset-voice", async (req, res) => {
  const theme = req.body?.theme as HolidayTheme;
  const lineId = Number(req.body?.lineId);
  const voice = req.body?.voice as PresetVoiceKey;
  if (!PRESET_VOICE_KEYS.includes(voice) || !Number.isInteger(lineId) || !presetLine(theme, lineId)) {
    return void res.status(400).json({ error: "Pick a ready-made message for this theme." });
  }
  try {
    res.json(await ensurePresetVoice(theme, lineId, voice, { record: req.isAuthenticated() }));
  } catch (error) {
    if (error instanceof PresetNotRecorded) {
      return void res.status(404).json({ error: "This message isn't recorded yet. Sign up free to hear it." });
    }
    req.log.error({ error, theme, lineId, voice }, "Ready-made card voice failed");
    res.status(503).json({ error: "The ready-made voice isn't available right now. Try again, or pick another voice." });
  }
});

// Admin: record every ready-made voice ahead of time so each one plays instantly.
let warming: { done: number; failed: number; total: number; running: boolean } | null = null;
router.post("/admin/holiday/preset-voices/warm", (req, res) => {
  if (!req.isAuthenticated() || !isAdminEmail(req.user.email)) return void res.status(403).json({ error: "Forbidden" });
  if (warming?.running) return void res.json(warming);
  const all = allPresets();
  const state = { done: 0, failed: 0, total: all.length, running: true };
  warming = state;
  void (async () => {
    for (const p of all) {
      try { await ensurePresetVoice(p.theme, p.line.id, p.voice); state.done++; } catch (error) {
        state.failed++;
        req.log.error({ error, theme: p.theme, lineId: p.line.id, voice: p.voice }, "Warming ready-made voice failed");
      }
    }
    state.running = false;
  })();
  res.json(state);
});
router.get("/admin/holiday/preset-voices/warm", (req, res) => {
  if (!req.isAuthenticated() || !isAdminEmail(req.user.email)) return void res.status(403).json({ error: "Forbidden" });
  res.json(warming ?? { done: 0, failed: 0, total: allPresets().length, running: false });
});

/** Caption requests per account per day (each one is a paid transcription). */
export const RECORDING_CAPTIONS_PER_DAY = 40;
const captionUse = new Map<string, { day: string; n: number }>();
function takeCaptionAllowance(userId: string): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const used = captionUse.get(userId);
  const n = used?.day === day ? used.n : 0;
  if (n >= RECORDING_CAPTIONS_PER_DAY) return false;
  captionUse.set(userId, { day, n: n + 1 });
  return true;
}

// Captions for a voice the customer recorded: what they actually said, in
// their own spelling when they followed the script they wrote.
router.post("/holiday/recording-captions", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
  const objectPath = typeof req.body?.objectPath === "string" ? req.body.objectPath : "";
  const script = typeof req.body?.script === "string" ? req.body.script.slice(0, 4000) : "";
  if (!objectPath.startsWith(`/objects/uploads/${req.user.id}/`) || objectPath.includes("..")) {
    return void res.status(400).json({ error: "Upload your recording first." });
  }
  if (!recordingCaptionsAvailable()) return void res.status(503).json({ error: "Captions are not available right now. Your card will play without them." });
  if (!takeCaptionAllowance(req.user.id)) return void res.status(429).json({ error: "You've made a lot of recordings today. Captions are paused until tomorrow." });
  try {
    const words = await transcribeRecording(await storage.getObjectEntitySignedUrl(objectPath, 15 * 60));
    if (!words.length) return void res.json({ captions: [], usedScript: false });
    res.json(captionsForRecording(words, script));
  } catch (error) {
    req.log.error({ error }, "Recording captions failed");
    res.status(502).json({ error: "We couldn't make captions for this recording. Try again, or create the card without them." });
  }
});

/** Card emails per account per day (each one is a real email send). */
export const CARD_EMAILS_PER_DAY = 30;
const cardEmailUse = new Map<string, { day: string; n: number }>();
function takeCardEmailAllowance(userId: string): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const used = cardEmailUse.get(userId);
  const n = used?.day === day ? used.n : 0;
  if (n >= CARD_EMAILS_PER_DAY) return false;
  cardEmailUse.set(userId, { day, n: n + 1 });
  return true;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Email a finished card to someone: the recipient gets a watch link
// (/v/:token, the video's share token), not the file itself.
router.post("/holiday/cards/:jobId/send-email", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
  // One address or a list (the form's + button adds fields): dedupe, cap 10.
  const rawList = Array.isArray(req.body?.to) ? req.body.to : [req.body?.to];
  const recipients = [...new Set(
    rawList.filter((t: unknown): t is string => typeof t === "string").map((t: string) => t.trim()).filter(Boolean),
  )] as string[];
  const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 300) : "";
  if (!recipients.length || recipients.length > 10 || recipients.some((t) => !EMAIL_RE.test(t) || t.length > 254)) {
    return void res.status(400).json({ error: "Enter a valid email address." });
  }
  const [job] = await db.select().from(jobsTable).where(and(
    eq(jobsTable.id, req.params.jobId),
    eq(jobsTable.userId, req.user.id),
  )).limit(1);
  const manifest = job?.manifest && typeof job.manifest === "object" ? (job.manifest as Record<string, unknown>) : {};
  if (!job || !manifest.holidayCard) return void res.status(404).json({ error: "Card not found." });
  if (job.status !== "ready" || !job.videoId) {
    return void res.status(409).json({ error: "Your card is still finishing. Try again in a moment." });
  }
  const [video] = await db.select().from(videosTable).where(eq(videosTable.id, job.videoId)).limit(1);
  if (!video || video.deletedAt) return void res.status(404).json({ error: "Card not found." });
  try {
    let token = video.shareToken;
    if (!token || !video.isPublic) {
      token = token ?? randomUUID().replace(/-/g, "");
      await db.update(videosTable).set({ shareToken: token, isPublic: true }).where(eq(videosTable.id, video.id));
    }
    const [user] = await db.select({ firstName: usersTable.firstName, email: usersTable.email })
      .from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
    const senderName = user?.firstName?.trim() || (user?.email ? user.email.split("@")[0] : "") || "A friend";
    const headline = (video.title ?? job.prompt ?? "A video card").replace(/^Holiday card:\s*/i, "");
    const theme = typeof manifest.holidayCard === "object" && manifest.holidayCard
      ? String((manifest.holidayCard as { theme?: unknown }).theme ?? "")
      : "";
    // One email per recipient (never a group thread); the daily allowance is
    // taken per actual send, and partial failures are reported, not hidden.
    const sentTo: string[] = [];
    const failed: string[] = [];
    for (const to of recipients) {
      if (!takeCardEmailAllowance(req.user.id)) { failed.push(to); continue; }
      try {
        await sendCardEmail({
          to,
          replyTo: user?.email ?? undefined,
          senderName,
          headline,
          note,
          watchUrl: cardWatchUrl(token),
          ...(theme ? { theme } : {}),
        });
        sentTo.push(to);
      } catch {
        failed.push(to);
      }
    }
    if (!sentTo.length) {
      return void res.status(502).json({ error: "The email couldn't be sent. Please try again." });
    }
    res.json({ ok: true, sentTo, ...(failed.length ? { failed } : {}) });
  } catch (error) {
    req.log.error({ error, jobId: job.id }, "Card email failed");
    res.status(502).json({ error: "The email couldn't be sent. Please try again." });
  }
});

export default router;
