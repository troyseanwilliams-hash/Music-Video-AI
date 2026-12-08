import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { cancelSubscriptionsForClosedAccount } from "./accountClosure.js";

type Sub = { id: string; status: Stripe.Subscription.Status };

function fakeStripe(opts: {
  stored?: Sub | "missing" | "error";
  listed?: Sub[];
  cancelError?: "missing" | "error";
}) {
  const missing = Object.assign(new Error("No such subscription"), { code: "resource_missing" });
  const boom = Object.assign(new Error("Stripe is down"), { code: "api_error" });
  const cancel = vi.fn(async (id: string) => {
    if (opts.cancelError === "missing") throw missing;
    if (opts.cancelError === "error") throw boom;
    return { id, status: "canceled" };
  });
  const stripe = {
    subscriptions: {
      retrieve: vi.fn(async () => {
        if (opts.stored === "missing") throw missing;
        if (opts.stored === "error") throw boom;
        return opts.stored;
      }),
      list: vi.fn(() => ({
        async *[Symbol.asyncIterator]() {
          for (const s of opts.listed ?? []) yield s;
        },
      })),
      cancel,
    },
  } as unknown as Stripe;
  return { stripe, cancel };
}

const account = { id: "user_1", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" };

describe("cancelSubscriptionsForClosedAccount", () => {
  it("cancels the stored subscription and any other live one on the customer", async () => {
    const { stripe, cancel } = fakeStripe({
      stored: { id: "sub_1", status: "active" },
      listed: [
        { id: "sub_1", status: "active" },
        { id: "sub_2", status: "past_due" },
        { id: "sub_old", status: "canceled" },
      ],
    });
    const result = await cancelSubscriptionsForClosedAccount(stripe, account);
    expect(result.sort()).toEqual(["sub_1", "sub_2"]);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledWith(
      "sub_1",
      { invoice_now: false, prorate: false },
      { idempotencyKey: "account-close:user_1:sub_1" },
    );
  });

  it("does nothing when there is no live subscription", async () => {
    const { stripe, cancel } = fakeStripe({
      stored: { id: "sub_1", status: "canceled" },
      listed: [{ id: "sub_1", status: "canceled" }],
    });
    expect(await cancelSubscriptionsForClosedAccount(stripe, account)).toEqual([]);
    expect(cancel).not.toHaveBeenCalled();
  });

  it("treats a subscription Stripe no longer knows about as done", async () => {
    const { stripe } = fakeStripe({ stored: "missing", listed: [] });
    expect(await cancelSubscriptionsForClosedAccount(stripe, account)).toEqual([]);
  });

  it("throws on other Stripe errors so the account stays open", async () => {
    const { stripe } = fakeStripe({ stored: "error" });
    await expect(cancelSubscriptionsForClosedAccount(stripe, account)).rejects.toThrow("Stripe is down");
  });

  it("throws when a cancel call fails", async () => {
    const { stripe } = fakeStripe({
      stored: { id: "sub_1", status: "active" },
      listed: [],
      cancelError: "error",
    });
    await expect(cancelSubscriptionsForClosedAccount(stripe, account)).rejects.toThrow("Stripe is down");
  });

  it("skips Stripe entirely for an account that never paid", async () => {
    const { stripe } = fakeStripe({});
    const result = await cancelSubscriptionsForClosedAccount(stripe, {
      id: "user_2",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    });
    expect(result).toEqual([]);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(stripe.subscriptions.list).not.toHaveBeenCalled();
  });
});
