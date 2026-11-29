// Holiday video cards: plan status and the shared theme music.
import { Router } from "express";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, jobsTable, lockActiveCredits, usersTable } from "@workspace/db";
import { canUseBrandKit } from "../lib/paidCreditEntitlement.js";
import { HOLIDAY_THEMES, HOLIDAY_THEME_IDS, holidayMusicPath, HOLIDAY_CARD_CREDITS, type HolidayTheme } from "../lib/holidayCards.js";
import { synthesizeMusic } from "../lib/narration.js";
import { ObjectStorageService } from "../lib/objectStorage.js";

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
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Unauthorized" });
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

export default router;
