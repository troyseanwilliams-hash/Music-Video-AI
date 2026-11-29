// Gift plans: buy one (Stripe one-time payment), see the code, redeem it.
import { Router, type IRouter, type Request } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, usersTable } from "@workspace/db";
import { getUncachableStripeClient } from "../lib/stripeClient.js";
import {
  GIFT_MESSAGE_MAX, GIFT_MONTHS, GIFT_NAME_MAX, GIFT_PLAN_IDS, GIFT_PLANS, giftCredits, giftLabel, giftMetadata,
  giftOptions, giftPriceCents, newGiftCode, parseGiftMeta, type GiftMonths,
} from "../lib/giftPlans.js";
import { findGiftPayment, GiftError, redeemGift } from "../lib/giftRedeem.js";
import { createApplyLimiter } from "../lib/partnerApplication.js";

const router: IRouter = Router();

function appUrl(req: Request, path: string): string {
  const domain = process.env["REPLIT_DOMAINS"]?.split(",")[0];
  return domain ? `https://${domain}${path}` : `${req.protocol}://${req.get("host") ?? "localhost"}${path}`;
}

// Per hour, by IP (checkout) and by account (redeem, so codes can't be guessed).
const allowCheckout = createApplyLimiter(20);
const allowRedeem = createApplyLimiter(20);

const CheckoutSchema = z.object({
  plan: z.enum(GIFT_PLAN_IDS),
  months: z.union([z.literal(1), z.literal(3), z.literal(12)]),
  recipientEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  fromName: z.string().trim().max(GIFT_NAME_MAX).optional(),
  message: z.string().trim().max(GIFT_MESSAGE_MAX).optional(),
}).strict();

router.get("/gifts/options", (_req, res) => {
  res.json({ options: giftOptions(), months: GIFT_MONTHS });
});

// Anyone can buy a gift; a signed-in buyer's checkout is tied to their account.
router.post("/gifts/checkout", async (req, res) => {
  if (!allowCheckout(req.ip ?? "unknown")) return void res.status(429).json({ error: "Too many tries. Please wait a bit and try again." });
  const parsed = CheckoutSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: "Please check the gift details.", issues: parsed.error.issues });
  const { plan, months } = parsed.data;
  const gift = {
    code: newGiftCode(),
    plan,
    months: months as GiftMonths,
    recipientEmail: parsed.data.recipientEmail || null,
    fromName: parsed.data.fromName || null,
    message: parsed.data.message || null,
  };
  try {
    const stripe = await getUncachableStripeClient();
    let customer: string | undefined;
    let customerEmail: string | undefined;
    if (req.isAuthenticated()) {
      const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
      customer = user?.stripeCustomerId ?? undefined;
      if (!customer) customerEmail = user?.email ?? undefined;
    }
    const metadata = giftMetadata(gift);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...(customer ? { customer } : customerEmail ? { customer_email: customerEmail } : {}),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: giftPriceCents(plan, gift.months),
          product_data: {
            name: `Gift: ${giftLabel(plan, gift.months)}`,
            description: `${giftCredits(plan, gift.months).toLocaleString("en-US")} credits for the person you give it to. One-time payment, nothing renews.`,
          },
        },
      }],
      allow_promotion_codes: true,
      metadata,
      payment_intent_data: { metadata, description: `Gift: ${giftLabel(plan, gift.months)}` },
      success_url: appUrl(req, "/gift?session_id={CHECKOUT_SESSION_ID}"),
      cancel_url: appUrl(req, "/gift?status=cancelled"),
      custom_text: {
        submit: { message: "You'll get a gift code right after paying, by email and on the next page. The plan starts when the code is redeemed." },
      },
    });
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    req.log.info({ plan, months, signedIn: req.isAuthenticated() }, "Gift checkout started");
    res.json({ url: session.url });
  } catch (err) {
    req.log.error({ err }, "Gift checkout failed");
    res.status(500).json({ error: "Checkout could not start. Please try again." });
  }
});

// The success page shows the code for a paid gift checkout.
router.get("/gifts/session/:id", async (req, res) => {
  const id = req.params.id;
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) return void res.status(400).json({ error: "Invalid checkout." });
  try {
    const stripe = await getUncachableStripeClient();
    const session = await stripe.checkout.sessions.retrieve(id);
    const gift = parseGiftMeta(session.metadata);
    if (!gift) return void res.status(404).json({ error: "Gift not found." });
    if (session.payment_status !== "paid") return void res.json({ paid: false });
    res.json({
      paid: true,
      code: gift.code,
      plan: gift.plan,
      planName: GIFT_PLANS[gift.plan].name,
      months: gift.months,
      credits: giftCredits(gift.plan, gift.months),
      recipientEmail: gift.recipientEmail,
      buyerEmail: session.customer_details?.email ?? null,
      amount: (session.amount_total ?? 0) / 100,
    });
  } catch (err) {
    req.log.warn({ err }, "Gift session lookup failed");
    res.status(404).json({ error: "Gift not found." });
  }
});

router.post("/gifts/redeem", async (req, res) => {
  if (!req.isAuthenticated()) return void res.status(401).json({ error: "Sign in or create a free account to redeem your gift." });
  if (!allowRedeem(req.user.id)) return void res.status(429).json({ error: "Too many tries. Please wait an hour and try again." });
  const code = typeof req.body?.code === "string" ? req.body.code : "";
  try {
    const stripe = await getUncachableStripeClient();
    const { pi, gift } = await findGiftPayment(stripe, code);
    const result = await redeemGift(req.user.id, pi, gift);
    // Informational only; the credit grant is what makes a code single-use.
    stripe.paymentIntents.update(pi.id, { metadata: { giftRedeemedBy: req.user.id, giftRedeemedAt: new Date().toISOString() } })
      .catch((err) => req.log.warn({ err }, "Could not mark gift redeemed in Stripe"));
    res.json({ ok: true, label: result.label, credits: result.credits, until: result.until.toISOString(), extended: result.extended });
  } catch (err) {
    if (err instanceof GiftError) return void res.status(err.status).json({ error: err.message, code: err.code });
    req.log.error({ err }, "Gift redeem failed");
    res.status(500).json({ error: "Something went wrong redeeming the gift. Please try again." });
  }
});

export default router;
