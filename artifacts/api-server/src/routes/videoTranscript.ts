import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  extractYouTubeVideoId,
  fetchYouTubeTranscript,
  FRIENDLY_ERRORS,
  YouTubeCaptionError,
  YouTubeCaptionFailure,
  type YouTubeTranscriptResult,
} from "../lib/youtubeCaptions.js";
import { dbTranscriptStore, type TranscriptStore } from "../lib/transcriptStore.js";

const requestSchema = z.object({
  url: z.string().trim().min(1).max(2048),
});

// Simple per-user sliding-window rate limit: 20 requests / hour (no credit charge).
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX = 20;

export function createVideoTranscriptRouter(
  fetcher: (videoId: string) => Promise<YouTubeTranscriptResult> = fetchYouTubeTranscript,
  rateLimitMax = RATE_LIMIT_MAX,
  store: TranscriptStore = dbTranscriptStore,
) {
  const router = Router();
  const hits = new Map<string, number[]>();

  function isRateLimited(userId: string): boolean {
    const now = Date.now();
    const recent = (hits.get(userId) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (recent.length >= rateLimitMax) {
      hits.set(userId, recent);
      return true;
    }
    recent.push(now);
    hits.set(userId, recent);

    // Opportunistic cleanup so stale user buckets don't accumulate indefinitely.
    if (hits.size > 500) {
      for (const [key, timestamps] of hits) {
        if (timestamps.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
          hits.delete(key);
        }
      }
    }
    return false;
  }

  router.post("/transcripts/youtube", async (req: Request, res: Response) => {
    try {
      if (!req.isAuthenticated()) {
        return void res.status(401).json({ error: "Unauthorized" });
      }

      if (isRateLimited(req.user.id)) {
        return void res.status(429).json({
          code: "rate_limited",
          error: "You've reached the limit of 20 video link transcripts per hour. Please try again later.",
        });
      }

      const parsed = requestSchema.safeParse(req.body);
      if (!parsed.success) {
        return void res.status(FRIENDLY_ERRORS.invalid_link.status).json({
          code: "invalid_link",
          error: FRIENDLY_ERRORS.invalid_link.message,
        });
      }

      const videoId = extractYouTubeVideoId(parsed.data.url);
      if (!videoId) {
        return void res.status(FRIENDLY_ERRORS.invalid_link.status).json({
          code: "invalid_link",
          error: FRIENDLY_ERRORS.invalid_link.message,
        });
      }

      const transcript = await fetcher(videoId);
      // Every fetched transcript is saved to the user's library. A save failure must not
      // throw away a transcript the user already has on screen, so it is reported instead.
      try {
        const saved = await store.saveVideoTranscript(req.user.id, transcript);
        return void res.json({ ...transcript, id: saved.id, savedAt: saved.savedAt, saved: true });
      } catch (saveErr) {
        req.log?.error?.({ err: saveErr }, "Failed to save video transcript");
        return void res.json({ ...transcript, saved: false });
      }
    } catch (err) {
      if (err instanceof YouTubeCaptionError) {
        req.log?.warn?.({
          code: err.code,
          httpStatus: err.httpStatus,
          attempts: err instanceof YouTubeCaptionFailure ? err.attempts : undefined,
        }, "YouTube transcript request failed");
        return void res.status(err.httpStatus).json({
          code: err.code,
          error: err.message,
        });
      }
      req.log?.error?.({ code: "transcript_failed" }, "Unexpected error fetching YouTube transcript");
      return void res.status(FRIENDLY_ERRORS.transcript_failed.status).json({
        code: "transcript_failed",
        error: FRIENDLY_ERRORS.transcript_failed.message,
      });
    }
  });

  router.get("/transcripts", async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
    try {
      return void res.json({ transcripts: await store.list(req.user.id) });
    } catch (err) {
      req.log?.error?.({ err }, "Failed to list saved transcripts");
      return void res.status(500).json({ error: "We couldn't load your saved transcripts. Please try again." });
    }
  });

  router.get("/transcripts/:id", async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
    try {
      const transcript = await store.getVideoTranscript(req.user.id, String(req.params.id));
      if (!transcript) return void res.status(404).json({ error: "Transcript not found." });
      return void res.json(transcript);
    } catch (err) {
      req.log?.error?.({ err }, "Failed to load saved transcript");
      return void res.status(500).json({ error: "We couldn't load this transcript. Please try again." });
    }
  });

  router.delete("/transcripts/:id", async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
    try {
      const deleted = await store.deleteVideoTranscript(req.user.id, String(req.params.id));
      if (!deleted) return void res.status(404).json({ error: "Transcript not found." });
      return void res.status(204).end();
    } catch (err) {
      req.log?.error?.({ err }, "Failed to delete saved transcript");
      return void res.status(500).json({ error: "We couldn't delete this transcript. Please try again." });
    }
  });

  return router;
}

export default createVideoTranscriptRouter();
