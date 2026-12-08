import type Stripe from "stripe";

/**
 * Subscription statuses that can still produce a charge. Everything else
 * ("canceled", "incomplete_expired") is already finished.
 */
const BILLABLE_STATUSES = new Set<Stripe.Subscription.Status>([
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
  "paused",
]);

export interface ClosingAccount {
  id: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

function isMissingResource(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: unknown }).code === "resource_missing"
  );
}

/**
 * Cancels every subscription that could still bill this account, so closing
 * an account always stops future charges. Cancels immediately (the account is
 * disabled, so there is nothing left to use) and never creates a new invoice.
 *
 * Covers the subscription stored on the user plus any other live one on the
 * same Stripe customer, in case the stored ID is stale. A subscription Stripe
 * no longer knows about counts as done. Any other Stripe error is thrown, so
 * the caller can keep the account open rather than close it with billing still
 * running.
 *
 * Returns the IDs of the subscriptions it canceled.
 */
export async function cancelSubscriptionsForClosedAccount(
  stripe: Stripe,
  account: ClosingAccount,
): Promise<string[]> {
  const toCancel = new Set<string>();

  if (account.stripeSubscriptionId) {
    try {
      const sub = await stripe.subscriptions.retrieve(account.stripeSubscriptionId);
      if (BILLABLE_STATUSES.has(sub.status)) toCancel.add(sub.id);
    } catch (err) {
      if (!isMissingResource(err)) throw err;
    }
  }

  if (account.stripeCustomerId) {
    try {
      for await (const sub of stripe.subscriptions.list({
        customer: account.stripeCustomerId,
        status: "all",
        limit: 100,
      })) {
        if (BILLABLE_STATUSES.has(sub.status)) toCancel.add(sub.id);
      }
    } catch (err) {
      if (!isMissingResource(err)) throw err;
    }
  }

  const canceled: string[] = [];
  for (const id of toCancel) {
    try {
      await stripe.subscriptions.cancel(
        id,
        { invoice_now: false, prorate: false },
        { idempotencyKey: `account-close:${account.id}:${id}` },
      );
      canceled.push(id);
    } catch (err) {
      if (!isMissingResource(err)) throw err;
    }
  }
  return canceled;
}
