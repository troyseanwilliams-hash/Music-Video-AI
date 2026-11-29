// Redeeming gift codes and ending gifts when their months are up.
import { randomUUID } from "crypto";
import { and, eq, isNull, like, lt, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { creditGrantsTable, creditsTable, db, lockActiveCredits, usersTable } from "@workspace/db";
import { logger } from "./logger.js";
import {
  addMonths, giftCredits, giftGrantKey, giftLabel, giftRedeemBlock, normalizeGiftCode, parseGiftMeta, type GiftMeta,
} from "./giftPlans.js";

export class GiftError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Finds the paid gift payment for a code. Stripe search can lag ~1 minute behind a new payment. */
export async function findGiftPayment(stripe: Stripe, rawCode: string): Promise<{ pi: Stripe.PaymentIntent; gift: GiftMeta }> {
  const code = normalizeGiftCode(rawCode);
  if (!code) throw new GiftError(400, "GIFT_CODE_INVALID", "That doesn't look like a gift code. It looks like GIFT-XXXX-XXXX-XXXX.");
  const found = await stripe.paymentIntents.search({ query: `metadata['giftCode']:'${code}'`, limit: 5 });
  for (const hit of found.data) {
    // Re-read so the status and refunds are current, not search-index copies.
    const pi = await stripe.paymentIntents.retrieve(hit.id, { expand: ["latest_charge"] });
    const gift = parseGiftMeta(pi.metadata);
    if (!gift || gift.code !== code) continue;
    if (pi.status !== "succeeded") continue;
    const charge = pi.latest_charge as Stripe.Charge | null;
    if (charge && charge.amount_refunded > 0) {
      throw new GiftError(410, "GIFT_REFUNDED", "This gift was refunded, so the code no longer works.");
    }
    return { pi, gift };
  }
  throw new GiftError(404, "GIFT_NOT_FOUND",
    "We couldn't find that gift code. If it was bought in the last few minutes, wait a minute and try again.");
}

/** True when the user's current plan came from a gift. */
async function onGift(tx: Pick<typeof db, "select">, userId: string): Promise<boolean> {
  const [row] = await tx.select({ id: creditGrantsTable.id }).from(creditGrantsTable)
    .where(and(eq(creditGrantsTable.userId, userId), like(creditGrantsTable.stripeEventId, "gift:%"))).limit(1);
  return !!row;
}

/**
 * Gives the user the gift: an active plan until the end date (extended when
 * they are already on a gift) and all of its credits. Once per code.
 */
export async function redeemGift(userId: string, pi: Stripe.PaymentIntent, gift: GiftMeta, now = new Date()) {
  const credits = giftCredits(gift.plan, gift.months);
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select ${usersTable.id} from ${usersTable} where ${usersTable.id} = ${userId} for update`);
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) throw new GiftError(401, "UNAUTHORIZED", "Please sign in again.");

    const gifted = user.subscriptionStatus === "active" && !user.stripeSubscriptionId && await onGift(tx, userId);
    const block = giftRedeemBlock(user, gifted);
    if (block === "HAS_SUBSCRIPTION") {
      throw new GiftError(409, block, "You already have a paid plan. Gift codes can be redeemed after it ends, or by another account.");
    }
    if (block === "HAS_OTHER_PLAN") {
      throw new GiftError(409, block, "Your account already has a plan. Contact support and we'll apply the gift for you.");
    }

    await tx.insert(creditsTable).values({ id: randomUUID(), userId }).onConflictDoNothing({ target: creditsTable.userId });
    await lockActiveCredits(tx, userId);
    const [grant] = await tx.insert(creditGrantsTable).values({
      id: randomUUID(),
      userId,
      source: "subscription",
      creditsGranted: credits,
      stripeEventId: giftGrantKey(pi.id),
      stripePriceId: null,
    }).onConflictDoNothing().returning();
    if (!grant) throw new GiftError(409, "GIFT_USED", "This gift code has already been used.");

    const start = gifted && user.trialEndsAt && user.trialEndsAt > now ? user.trialEndsAt : now;
    const until = addMonths(start, gift.months);
    await tx.update(creditsTable).set({
      subscriptionCredits: sql`${creditsTable.subscriptionCredits} + ${credits}`,
      creditsRemaining: sql`${creditsTable.creditsRemaining} + ${credits}`,
    }).where(eq(creditsTable.userId, userId));
    // trialEndsAt doubles as the gift's end date (as for other comped plans).
    // A pointer to an old, ended Stripe subscription is cleared so the gift
    // owns the plan (redeeming is blocked while a subscription is live).
    await tx.update(usersTable).set({ subscriptionStatus: "active", trialEndsAt: until, stripeSubscriptionId: null })
      .where(eq(usersTable.id, userId));
    return { until, credits, extended: gifted };
  });
  logger.info({ userId, paymentIntent: pi.id, plan: gift.plan, months: gift.months }, "Gift redeemed");
  return { ...result, label: giftLabel(gift.plan, gift.months) };
}

/** Ends gifts whose months are up: back to no plan, unused plan credits removed. */
export async function expireGifts(now = new Date()): Promise<number> {
  const due = await db.selectDistinct({ id: usersTable.id }).from(usersTable)
    .innerJoin(creditGrantsTable, eq(creditGrantsTable.userId, usersTable.id))
    .where(and(
      eq(usersTable.subscriptionStatus, "active"),
      isNull(usersTable.stripeSubscriptionId),
      lt(usersTable.trialEndsAt, now),
      like(creditGrantsTable.stripeEventId, "gift:%"),
    ));
  let ended = 0;
  for (const { id } of due) {
    try {
      const done = await db.transaction(async (tx) => {
        await tx.execute(sql`select ${usersTable.id} from ${usersTable} where ${usersTable.id} = ${id} for update`);
        const [u] = await tx.update(usersTable).set({ subscriptionStatus: "none" }).where(and(
          eq(usersTable.id, id), eq(usersTable.subscriptionStatus, "active"),
          isNull(usersTable.stripeSubscriptionId), lt(usersTable.trialEndsAt, now),
        )).returning({ id: usersTable.id });
        if (!u) return false;
        await lockActiveCredits(tx, id);
        await tx.update(creditsTable).set({
          creditsRemaining: sql`${creditsTable.creditsRemaining} - ${creditsTable.subscriptionCredits}`,
          subscriptionCredits: 0,
        }).where(eq(creditsTable.userId, id));
        return true;
      });
      if (done) ended++;
    } catch (err) {
      logger.error({ err, userId: id }, "Ending a gift plan failed; retrying next sweep");
    }
  }
  if (ended) logger.info({ ended }, "Gift plans ended");
  return ended;
}

export function startGiftExpirySweep(): () => void {
  const run = () => void expireGifts().catch((err) => logger.error({ err }, "Gift expiry sweep failed"));
  const timer = setInterval(run, 60 * 60 * 1000);
  timer.unref();
  run();
  return () => clearInterval(timer);
}
