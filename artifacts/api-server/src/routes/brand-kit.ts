// A creator's brand kit: their watermark, card colours and default narrator
// voice, saved to their account so every project can use it. Stored as a
// private JSON object per user (no database change needed).
import { Router } from "express";
import { z } from "zod";
import { ObjectStorageService } from "../lib/objectStorage.js";
import { BrandWatermarkSchema } from "../lib/editorLayersSchema.js";
import { isAllowedNarrationVoice } from "../lib/narration.js";
import { canUseBrandKit } from "../lib/paidCreditEntitlement.js";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router = Router();
const storage = new ObjectStorageService();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const BrandKitSchema = z.object({
  watermark: BrandWatermarkSchema.nullable().optional(),
  /** Several saved marks; replaces the single watermark when present. */
  watermarks: z.array(BrandWatermarkSchema).max(4).nullable().optional(),
  colors: z.object({ bg: hex, accent: hex, text: hex }).strict().nullable().optional(),
  voiceId: z.string().max(100).nullable().optional(),
}).strict();
export type BrandKit = z.infer<typeof BrandKitSchema>;

const path = (userId: string) => `/objects/brand-kits/${userId}.json`;

export async function loadBrandKit(userId: string): Promise<BrandKit | null> {
  try {
    if (!(await storage.objectExists(path(userId)))) return null;
    const parsed = BrandKitSchema.safeParse(JSON.parse((await storage.downloadObjectBuffer(path(userId))).toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

router.get("/brand-kit", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
  res.json({ brandKit: await loadBrandKit(req.user.id) });
});

router.put("/brand-kit", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  if (!(await canUseBrandKit(db, user))) {
    return void res.status(403).json({ error: "Your brand kit comes with any plan or credit pack.", code: "BRAND_KIT_LOCKED" });
  }
  const parsed = BrandKitSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid brand kit." });
  const kit = parsed.data;
  const logos = [...(kit.watermark ? [kit.watermark] : []), ...(kit.watermarks ?? [])]
    .filter((w) => w.kind === "image").map((w) => w.objectPath ?? "");
  if (logos.some((logo) => !logo.startsWith(`/objects/uploads/${req.user.id}/`))) {
    return void res.status(403).json({ error: "Upload the logo to your account first." });
  }
  if (kit.voiceId && !isAllowedNarrationVoice(kit.voiceId)) return void res.status(400).json({ error: "Select an available narration voice." });
  // Merge with what is saved so each panel can save just its part.
  const merged = { ...(await loadBrandKit(req.user.id)), ...kit };
  await storage.uploadBrandKit(req.user.id, JSON.stringify(merged));
  res.json({ brandKit: merged });
});

export default router;
