// Admin-only Black Friday campaign: audience counts, a test send to the
// admin, and the real send. The real send records every recipient first
// (one row per user, unique per campaign), then sends in the background in
// Resend batches. Calling send again resumes unsent rows and never re-sends.
import { Router } from "express";
import { randomUUID } from "crypto";
import { and, asc, count, eq, isNotNull, sql } from "drizzle-orm";
import { db, emailCampaignRecipientsTable, emailCampaignsTable, usersTable } from "@workspace/db";
import { logger } from "../lib/logger.js";
import { looksGeneratedName } from "../lib/signupGuard.js";
import { unsubscribeHeaders, unsubscribeUrl } from "../lib/emailTemplates.js";
import { normalizeAppUrl } from "../lib/renderEmail.js";
import { BF_CAMPAIGN_ID, BF_ENDS_AT, BF_FROM, bfEmailHtml, bfEmailText, bfSubject, bfVariantFor, type BfVariant } from "../lib/bfCampaign.js";

const router = Router();
const APP_URL = normalizeAppUrl();
const BATCH = 50;

const isAdmin = (email?: string | null) =>
  !!(process.env.ADMIN_EMAIL && email && email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase());

function sameOrigin(req: { get(name: string): string | undefined }): boolean {
  const origin = req.get("origin");
  const host = req.get("host");
  try { return !!origin && !!host && new URL(origin).host === host; } catch { return false; }
}

/** Who receives it: every account with an email, not disabled, email updates on (unsubscribe turns this off). */
const audienceWhere = and(isNotNull(usersTable.email), eq(usersTable.isDisabled, false), eq(usersTable.notifyOnComplete, true));
/**
 * Bots signed strangers' addresses up with machine-made names ("Ot8ltIreV0").
 * Those people never asked for mail, so the campaign skips them.
 */
const looksReal = (u: { firstName?: string | null }) => !looksGeneratedName(u.firstName ?? "");

function message(user: { id: string; email: string; firstName?: string | null; subscriptionStatus?: string | null }) {
  const variant = bfVariantFor(user.subscriptionStatus);
  const unsub = unsubscribeUrl(APP_URL, user.id);
  return {
    from: BF_FROM,
    to: user.email,
    subject: bfSubject(variant),
    html: bfEmailHtml({ variant, unsubUrl: unsub, firstName: user.firstName }),
    text: bfEmailText(variant, unsub),
    headers: unsubscribeHeaders(unsub),
  };
}

async function resendBatch(emails: ReturnType<typeof message>[], idempotencyKey: string): Promise<{ ok: boolean; ids: string[]; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, ids: [], error: "RESEND_API_KEY is not set" };
  const r = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(emails),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await r.text();
  if (!r.ok) return { ok: false, ids: [], error: `Resend ${r.status}: ${text.slice(0, 300)}` };
  try {
    const data = (JSON.parse(text) as { data?: { id: string }[] }).data ?? [];
    return { ok: true, ids: data.map((d) => d.id) };
  } catch {
    return { ok: true, ids: [] };
  }
}

router.get("/admin/campaigns/bf2026", async (req, res) => {
  if (!req.isAuthenticated() || !isAdmin(req.user.email)) return void res.status(403).json({ error: "Forbidden" });
  const rows = await db.select({ status: usersTable.subscriptionStatus, firstName: usersTable.firstName }).from(usersTable).where(audienceWhere);
  const byVariant: Record<BfVariant, number> = { offer: 0, subscriber: 0 };
  let skippedBots = 0;
  for (const r of rows) {
    if (looksReal(r)) byVariant[bfVariantFor(r.status)] += 1;
    else skippedBots += 1;
  }
  const progress = await db.select({ status: emailCampaignRecipientsTable.status, n: count() }).from(emailCampaignRecipientsTable)
    .where(eq(emailCampaignRecipientsTable.campaignId, BF_CAMPAIGN_ID)).groupBy(emailCampaignRecipientsTable.status);
  res.json({ audience: { total: byVariant.offer + byVariant.subscriber, ...byVariant, skippedBots }, progress: Object.fromEntries(progress.map((p) => [p.status, Number(p.n)])), endsAt: BF_ENDS_AT.toISOString() });
});

router.post("/admin/campaigns/bf2026/test", async (req, res) => {
  if (!req.isAuthenticated() || !isAdmin(req.user.email)) return void res.status(403).json({ error: "Forbidden" });
  if (!sameOrigin(req)) return void res.status(403).json({ error: "Same-origin request required" });
  const me = { id: req.user.id, email: process.env.ADMIN_EMAIL!, firstName: null };
  const emails = (["offer", "subscriber"] as const).map((v) => {
    const m = message({ ...me, subscriptionStatus: v === "subscriber" ? "active" : "none" });
    return { ...m, subject: `[TEST ${v === "offer" ? "free users" : "paying subscribers"}] ${m.subject}` };
  });
  const result = await resendBatch(emails, `bf2026-test-${randomUUID()}`);
  res.status(result.ok ? 200 : 502).json(result);
});

let sending = false;

async function sendPending(): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    for (;;) {
      if (Date.now() > BF_ENDS_AT.getTime()) { logger.warn("BF campaign: offer ended, stopping"); break; }
      const batch = await db.select({
        id: emailCampaignRecipientsTable.id, userId: emailCampaignRecipientsTable.userId, email: emailCampaignRecipientsTable.email,
        firstName: usersTable.firstName, subscriptionStatus: usersTable.subscriptionStatus, notify: usersTable.notifyOnComplete, disabled: usersTable.isDisabled,
      }).from(emailCampaignRecipientsTable)
        .innerJoin(usersTable, eq(usersTable.id, emailCampaignRecipientsTable.userId))
        .where(and(eq(emailCampaignRecipientsTable.campaignId, BF_CAMPAIGN_ID), eq(emailCampaignRecipientsTable.status, "pending")))
        .orderBy(asc(emailCampaignRecipientsTable.position)).limit(BATCH);
      if (!batch.length) {
        await db.update(emailCampaignsTable).set({ status: "completed", completedAt: new Date() }).where(eq(emailCampaignsTable.id, BF_CAMPAIGN_ID));
        logger.info("BF campaign: all recipients processed");
        break;
      }
      // Anyone who unsubscribed or was disabled since queueing is skipped.
      const skip = batch.filter((r) => !r.notify || r.disabled);
      const send = batch.filter((r) => r.notify && !r.disabled);
      if (skip.length) {
        await db.update(emailCampaignRecipientsTable).set({ status: "skipped" })
          .where(sql`${emailCampaignRecipientsTable.id} in (${sql.join(skip.map((s) => sql`${s.id}`), sql`, `)})`);
      }
      if (!send.length) continue;
      const ids = send.map((s) => s.id);
      await db.update(emailCampaignRecipientsTable).set({ status: "sending", claimedAt: new Date(), attempts: sql`${emailCampaignRecipientsTable.attempts} + 1` })
        .where(sql`${emailCampaignRecipientsTable.id} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
      const result = await resendBatch(send.map((r) => message({ id: r.userId, email: r.email, firstName: r.firstName, subscriptionStatus: r.subscriptionStatus })), `${BF_CAMPAIGN_ID}-${ids[0]}`);
      if (!result.ok) {
        await db.update(emailCampaignRecipientsTable).set({ status: "failed", lastError: result.error ?? "send failed" })
          .where(sql`${emailCampaignRecipientsTable.id} in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
        await db.update(emailCampaignsTable).set({ lastError: result.error ?? "send failed" }).where(eq(emailCampaignsTable.id, BF_CAMPAIGN_ID));
        logger.error({ error: result.error }, "BF campaign batch failed; stopping");
        break;
      }
      for (const [i, r] of send.entries()) {
        await db.update(emailCampaignRecipientsTable).set({ status: "sent", sentAt: new Date(), providerMessageId: result.ids[i] ?? null })
          .where(eq(emailCampaignRecipientsTable.id, r.id));
      }
      await db.update(emailCampaignsTable).set({ lastRunAt: new Date() }).where(eq(emailCampaignsTable.id, BF_CAMPAIGN_ID));
      await new Promise((r) => setTimeout(r, 1000)); // stay well under Resend's rate limit
    }
  } catch (err) {
    logger.error({ err }, "BF campaign send loop crashed");
  } finally {
    sending = false;
  }
}

router.post("/admin/campaigns/bf2026/send", async (req, res) => {
  if (!req.isAuthenticated() || !isAdmin(req.user.email)) return void res.status(403).json({ error: "Forbidden" });
  if (!sameOrigin(req)) return void res.status(403).json({ error: "Same-origin request required" });
  if (req.body?.confirm !== "SEND BF2026") return void res.status(400).json({ error: 'Send { "confirm": "SEND BF2026" } to start the real send.' });
  if (Date.now() > BF_ENDS_AT.getTime()) return void res.status(409).json({ error: "The offer has ended." });

  const queued = await db.transaction(async (tx) => {
    await tx.insert(emailCampaignsTable).values({ id: BF_CAMPAIGN_ID, subject: bfSubject("offer"), status: "sending", batchSize: BATCH, nextRunAt: new Date() }).onConflictDoNothing();
    const users = (await tx.select({ id: usersTable.id, email: usersTable.email, firstName: usersTable.firstName }).from(usersTable).where(audienceWhere).orderBy(asc(usersTable.createdAt), asc(usersTable.id)))
      .filter(looksReal);
    const [{ n }] = await tx.select({ n: count() }).from(emailCampaignRecipientsTable).where(eq(emailCampaignRecipientsTable.campaignId, BF_CAMPAIGN_ID));
    let position = Number(n);
    const values = users.map((u) => ({
      id: randomUUID(), campaignId: BF_CAMPAIGN_ID, userId: u.id, email: u.email!, position: position++, batchNumber: 0,
      status: "pending" as const, idempotencyKey: `${BF_CAMPAIGN_ID}-${u.id}`,
    }));
    for (let i = 0; i < values.length; i += 500) {
      await tx.insert(emailCampaignRecipientsTable).values(values.slice(i, i + 500)).onConflictDoNothing();
    }
    return users.length;
  });
  void sendPending();
  res.status(202).json({ started: true, audience: queued });
});

export default router;
