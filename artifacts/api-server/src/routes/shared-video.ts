// Public watch page data for a shared video (no auth), resolved by the
// video's share token — the same pattern as /music/shared/:token for
// soundtracks. Powers /v/:token, the link in "email this card" messages.
// A fresh signed URL is minted on every load, so the token link never expires.

import { Router, type Request, type Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db, videosTable } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage.js";

const router = Router();
const storage = new ObjectStorageService();

router.get("/shared/video/:token", async (req: Request, res: Response) => {
  const [row] = await db
    .select()
    .from(videosTable)
    .where(and(
      eq(videosTable.shareToken, String(req.params.token)),
      eq(videosTable.isPublic, true),
      isNull(videosTable.deletedAt),
    ))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({
    title: row.title,
    createdAt: row.createdAt,
    url: await storage.getObjectEntitySignedUrl(row.videoObjectPath, 3600),
    poster: row.thumbnailObjectPath
      ? await storage.getObjectEntitySignedUrl(row.thumbnailObjectPath, 3600)
      : null,
  });
});

export default router;
