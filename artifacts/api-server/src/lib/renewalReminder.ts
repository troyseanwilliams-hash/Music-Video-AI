// Renewal reminder emails for AIBeatSync subscriptions.
//
// Stripe sends a signed `invoice.upcoming` event a set number of days before
// each subscription renews (Stripe Dashboard → Settings → Billing →
// Subscriptions and emails → "Upcoming renewal events"). That preview has no
// invoice ID and is never synced or billed; we only use it to email the
// customer, through Resend, that their plan is about to renew.
//
// Best-effort by design: this never throws, so a mail problem can't make
// Stripe retry the webhook or affect billing.

import type Stripe from "stripe";
import { Resend } from "resend";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger.js";
import { ctaButton, detailRow, detailTable, emailShell, escapeHtml } from "./emailTemplates.js";

const FROM = "AIBeatSync <notifications@aibeatsync.com>";
const RENEWING_STATUSES = new Set<Stripe.Subscription.Status>(["active", "trialing"]);

export interface RenewalReminderDetails {
  planName: string;
  interval: "month" | "year" | string;
  amountCents: number;
  currency: string;
  renewsAt: Date;
  credits: number | null;
  firstName: string | null;
  manageUrl: string;
}

/** Why a reminder is (not) sent. Pure, so it is easy to test. */
export function renewalSkipReason(
  sub: Pick<Stripe.Subscription, "status" | "cancel_at_period_end" | "cancel_at">,
  invoice: Pick<Stripe.Invoice, "amount_due">,
): string | null {
  if (!RENEWING_STATUSES.has(sub.status)) return `subscription status ${sub.status}`;
  if (sub.cancel_at_period_end || sub.cancel_at) return "subscription is set to cancel";
  if (!invoice.amount_due || invoice.amount_due <= 0) return "nothing will be charged";
  return null;
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}

export function formatRenewalDate(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export function renewalReminderSubject(d: RenewalReminderDetails): string {
  const date = d.renewsAt.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return `Your AIBeatSync ${d.planName} plan renews on ${date}`;
}

export function renderRenewalReminderHtml(d: RenewalReminderDetails): string {
  const amount = formatMoney(d.amountCents, d.currency);
  const date = formatRenewalDate(d.renewsAt);
  const period = d.interval === "year" ? "yearly" : d.interval === "month" ? "monthly" : escapeHtml(d.interval);
  const hello = d.firstName ? `Hi ${escapeHtml(d.firstName)},` : "Hi there,";
  return emailShell(
    `
      <h1 style="font-size:22px;margin:0 0 12px">Your plan renews soon</h1>
      <p style="font-size:15px;line-height:1.6;color:#333;margin:0 0 16px">
        ${hello} this is a friendly heads-up that your AIBeatSync <strong>${escapeHtml(d.planName)}</strong>
        subscription will renew automatically on <strong>${escapeHtml(date)}</strong>.
        ${d.credits ? `Your renewal adds <strong>${d.credits.toLocaleString("en-US")} credits</strong> to your account.` : ""}
      </p>
      ${detailTable(
        detailRow("Plan", `${escapeHtml(d.planName)} (${period})`, { strong: true }) +
          detailRow("Renews on", escapeHtml(date)) +
          detailRow("Amount", escapeHtml(amount)) +
          (d.credits ? detailRow("Credits", d.credits.toLocaleString("en-US")) : ""),
      )}
      <p style="font-size:14px;line-height:1.6;color:#555;margin:16px 0 0">
        Nothing to do if you'd like to keep creating — we'll charge the card on file.
        Want to change plans, update your card or cancel? You can do it any time before the renewal date.
      </p>
      ${ctaButton(escapeHtml(d.manageUrl), "Manage my plan")}
    `,
    {
      footerNote:
        "You're receiving this because you have an active AIBeatSync subscription. Questions? Just reply. — Your friends at AIBeatSync · 945 Ironwood Dr, Carmel, IN 46033",
    },
  );
}

export function renderRenewalReminderText(d: RenewalReminderDetails): string {
  const amount = formatMoney(d.amountCents, d.currency);
  const date = formatRenewalDate(d.renewsAt);
  return [
    d.firstName ? `Hi ${d.firstName},` : "Hi there,",
    "",
    `Your AIBeatSync ${d.planName} subscription renews automatically on ${date} for ${amount}.` +
      (d.credits ? ` Your renewal adds ${d.credits.toLocaleString("en-US")} credits.` : ""),
    "",
    "Nothing to do if you'd like to keep creating. To change plans, update your card or cancel before the renewal date:",
    d.manageUrl,
    "",
    "Your friends at AIBeatSync",
    "945 Ironwood Dr, Carmel, IN 46033",
  ].join("\n");
}

function periodEndOf(sub: Stripe.Subscription): number | null {
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  if (typeof item?.current_period_end === "number") return item.current_period_end;
  const legacy = (sub as Stripe.Subscription & { current_period_end?: number }).current_period_end;
  return typeof legacy === "number" ? legacy : null;
}

/**
 * Handle a signed `invoice.upcoming` preview: email the customer that their
 * subscription renews soon. Never throws.
 */
export async function sendRenewalReminder(
  invoice: Stripe.Invoice,
  subscriptionId: string | null,
  stripe: Stripe,
): Promise<"sent" | "skipped" | "failed"> {
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  try {
    if (!customerId || !subscriptionId) {
      logger.info({ customerId, subscriptionId }, "Renewal reminder skipped: no customer or subscription");
      return "skipped";
    }
    if (!process.env.RESEND_API_KEY) {
      logger.warn({ subscriptionId }, "Renewal reminder skipped: RESEND_API_KEY not set");
      return "skipped";
    }

    const [user] = await db.select().from(usersTable).where(eq(usersTable.stripeCustomerId, customerId)).limit(1);
    const email = user?.email ?? invoice.customer_email ?? null;
    if (!email) {
      logger.info({ customerId, subscriptionId }, "Renewal reminder skipped: no email for customer");
      return "skipped";
    }

    const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["items.data.price.product"] });
    const skip = renewalSkipReason(sub, invoice);
    if (skip) {
      logger.info({ subscriptionId, reason: skip }, "Renewal reminder skipped");
      return "skipped";
    }

    const price = sub.items.data[0]?.price;
    const product = price && typeof price.product === "object" && !("deleted" in price.product && price.product.deleted)
      ? (price.product as Stripe.Product)
      : null;
    const credits = parseInt(price?.metadata?.["credits"] ?? "", 10);
    const renewUnix = invoice.next_payment_attempt ?? periodEndOf(sub) ?? invoice.period_end;
    const appUrl = (process.env.APP_URL || "https://aibeatsync.com").replace(/\/+$/, "");

    const details: RenewalReminderDetails = {
      planName: product?.name ?? price?.nickname ?? "AIBeatSync",
      interval: price?.recurring?.interval ?? "month",
      amountCents: invoice.amount_due,
      currency: invoice.currency || "usd",
      renewsAt: new Date(renewUnix * 1000),
      credits: Number.isFinite(credits) && credits > 0 ? credits : null,
      firstName: (user?.firstName ?? "").trim() || null,
      manageUrl: `${appUrl}/pricing`,
    };

    const resend = new Resend(process.env.RESEND_API_KEY);
    const result = await resend.emails.send(
      {
        from: FROM,
        to: email,
        subject: renewalReminderSubject(details),
        html: renderRenewalReminderHtml(details),
        text: renderRenewalReminderText(details),
      },
      // One reminder per subscription per renewal, even if Stripe redelivers.
      { idempotencyKey: `renewal-reminder/${subscriptionId}/${renewUnix}` },
    );
    if (result.error) {
      logger.error({ err: result.error, subscriptionId }, "Renewal reminder email failed");
      return "failed";
    }
    logger.info({ subscriptionId, userId: user?.id, renewsAt: details.renewsAt.toISOString() }, "Renewal reminder sent");
    return "sent";
  } catch (err) {
    logger.error({ err, customerId, subscriptionId }, "Renewal reminder failed");
    return "failed";
  }
}
