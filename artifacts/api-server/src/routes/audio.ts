import { Router } from "express";
import { randomUUID } from "crypto";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage.js";
import { analyzeAudioBuffer } from "../lib/audioAnalysis.js";
import { fetchTrustedSunoCdn, isSunoShareUrl, resolveSunoUrl } from "../lib/sunoResolver.js";
import { signAudioAnalysisReceipt } from "../lib/audioAnalysisReceipt.js";
import { and, eq, isNull } from "drizzle-orm";
import { db, soundtracksTable } from "@workspace/db";

const router = Router();
const storageService = new ObjectStorageService();
const MAX_IMPORTED_AUDIO_BYTES = 50 * 1024 * 1024;

export async function readBoundedAudio(response: Response): Promise<Buffer> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_IMPORTED_AUDIO_BYTES) {
    throw new Error("Imported audio is too large.");
  }
  if (!response.body) throw new Error("Imported audio has no content.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMPORTED_AUDIO_BYTES) throw new Error("Imported audio is too large.");
      chunks.push(value);
    }
  } finally {
    if (size > MAX_IMPORTED_AUDIO_BYTES) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

// Import audio from a Suno (fully supported) or YouTube link into object
// storage so it can be used like an uploaded track — powers "Add from link"
// in the Remix Lab. Returns { objectPath, url, title } on success.
router.post("/audio/import-from-link", async (req, res) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const rawUrl = String((req.body as Record<string, unknown>)?.url ?? "").trim();
  if (!rawUrl) {
    res.status(400).json({ error: "A Suno song link is required." });
    return;
  }

  const isSuno = isSunoShareUrl(rawUrl);

  try {
    let audioUrl: string;
    let title = String((req.body as Record<string, unknown>)?.title ?? "").trim() || "Imported track";

    if (isSuno) {
      const track = await resolveSunoUrl(rawUrl);
      audioUrl = track.audioUrl;
      title = track.title || title;
    } else {
      res.status(400).json({ error: "Paste a valid Suno song or short share link." });
      return;
    }

    // Download the resolved audio and store it.
    const dl = await fetchTrustedSunoCdn(audioUrl, {
      headers: { "User-Agent": "AIBeatSync/1.0" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!dl.ok) {
      res.status(422).json({ error: `Could not fetch the track (status ${dl.status}). Make sure it's public.` });
      return;
    }
    if (!/^audio\/(mpeg|mp3|x-mpeg|mpeg3)(?:\s*;|$)/i.test(dl.headers.get("content-type") ?? "")) {
      await dl.body?.cancel();
      res.status(422).json({ error: "Suno returned a page or invalid audio instead of an MP3." });
      return;
    }
    const buffer = await readBoundedAudio(dl);
    const analysis = await analyzeAudioBuffer(buffer, "mp3").catch(() => null);
    if (!analysis) {
      res.status(422).json({ error: "The imported file is not valid audio." });
      return;
    }
    title = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200)
      || "Imported track";
    const songId = randomUUID();
    const objectPath = await storageService.uploadAudioBuffer(buffer, songId, "mp3", req.user.id);
    let soundtrackId: string;
    try {
      const [existing] = await db.select({ id: soundtracksTable.id })
        .from(soundtracksTable)
        .where(and(
          eq(soundtracksTable.userId, req.user.id),
          eq(soundtracksTable.objectPath, objectPath),
          isNull(soundtracksTable.deletedAt),
        ))
        .limit(1);
      soundtrackId = existing?.id ?? songId;
      if (!existing) {
        await db.insert(soundtracksTable).values({
          id: soundtrackId,
          userId: req.user.id,
          title,
          prompt: null,
          objectPath,
          ext: "mp3",
          durationSeconds: Math.max(1, Math.round(analysis.durationSeconds)),
          provider: isSuno ? "suno-import" : "direct-import",
          isPublic: false,
          shareToken: null,
        });
      }
    } catch (error) {
      await storageService.deleteObject(objectPath).catch(() => {});
      throw error;
    }
    const signedUrl = await storageService.getObjectEntitySignedUrl(objectPath, 3600);

    res.json({ objectPath, url: signedUrl, title, soundtrackId });
  } catch (err) {
    req.log.warn({ err, url: rawUrl }, "Audio import failed");
    // Suno now encrypts its song audio, so links can't be imported: point people
    // to downloading the file from Suno and uploading it instead.
    if (isSuno && err instanceof Error && /Suno audio is unavailable/i.test(err.message)) {
      res.status(422).json({
        error: "Suno no longer allows importing from a link. Open the song on suno.com, choose ⋯ → Download → MP3 Audio (or WAV), then upload the file.",
        code: "SUNO_LINKS_UNSUPPORTED",
      });
      return;
    }
    res.status(502).json({ error: err instanceof Error ? err.message : "Could not import audio from link" });
  }
});

router.post("/audio/analyze", async (req, res) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const objectPath: unknown = (req.body as Record<string, unknown>)?.objectPath;
  if (typeof objectPath !== "string" || !objectPath.trim()) {
    res.status(400).json({ error: "objectPath is required" });
    return;
  }

  const userUploadPrefix = `/objects/uploads/${req.user.id}/`;
  const userAudioPrefix = `/objects/audio/${req.user.id}/`;
  const ownerScoped =
    objectPath.startsWith(userUploadPrefix)
    || objectPath.startsWith(userAudioPrefix);
  if (!ownerScoped) {
    const [ownedTrack] = await db
      .select({ id: soundtracksTable.id })
      .from(soundtracksTable)
      .where(and(
        eq(soundtracksTable.userId, req.user.id),
        eq(soundtracksTable.objectPath, objectPath),
        isNull(soundtracksTable.deletedAt),
      ))
      .limit(1);
    if (!ownedTrack) {
      res.status(404).json({ error: "Audio file not found" });
      return;
    }
  }

  let file;
  try {
    file = await storageService.getObjectEntityFile(objectPath);
  } catch (err) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Audio file not found" });
      return;
    }
    throw err;
  }

  let buf: Buffer;
  try {
    buf = await storageService.downloadObjectBuffer(objectPath);
  } catch {
    res.status(422).json({ error: "Could not download audio file" });
    return;
  }

  const filename = objectPath.split("/").pop() ?? "";
  const dotIdx = filename.lastIndexOf(".");
  const ext = dotIdx !== -1 ? filename.slice(dotIdx + 1).toLowerCase() : "mp3";

  let analysis;
  try {
    analysis = await analyzeAudioBuffer(buf, ext);
  } catch {
    res.status(422).json({ error: "Could not decode or analyse audio file" });
    return;
  }

  const analysisReceipt = signAudioAnalysisReceipt({
    userId: req.user.id,
    objectPath,
    analysis,
  });
  res.json({ ...analysis, analysisReceipt });
});

export default router;
