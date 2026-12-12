import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  user: null as Record<string, unknown> | null,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send: mocks.send } };
  }),
}));

vi.mock("@workspace/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@workspace/db")>()),
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => (mocks.user ? [mocks.user] : []) }) }),
    }),
  },
}));

vi.mock("./logger.js", () => ({ logger: mocks.logger }));

import {
  renderRenewalReminderHtml,
  renewalReminderSubject,
  renewalSkipReason,
  sendRenewalReminder,
} from "./renewalReminder.js";

const RENEW_UNIX = Date.UTC(2026, 11, 18, 15, 0, 0) / 1000;

function subscription(overrides: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    items: {
      data: [
        {
          current_period_end: RENEW_UNIX,
          price: {
            nickname: "Pro Monthly",
            metadata: { credits: "2500" },
            recurring: { interval: "month" },
            product: { id: "prod_1", name: "Pro" },
          },
        },
      ],
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

function stripeWith(sub: Stripe.Subscription): Stripe {
  return { subscriptions: { retrieve: vi.fn(async () => sub) } } as unknown as Stripe;
}

const invoice = {
  id: null,
  customer: "cus_1",
  amount_due: 4500,
  currency: "usd",
  next_payment_attempt: RENEW_UNIX,
  period_end: RENEW_UNIX,
} as unknown as Stripe.Invoice;

describe("renewal reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test";
    mocks.user = { id: "user_1", email: "fan@example.test", firstName: "Sam", stripeCustomerId: "cus_1" };
    mocks.send.mockResolvedValue({ data: { id: "email_1" }, error: null });
  });

  it("emails an active subscriber with plan, date, amount and credits", async () => {
    await expect(sendRenewalReminder(invoice, "sub_1", stripeWith(subscription()))).resolves.toBe("sent");

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const [payload, options] = mocks.send.mock.calls[0];
    expect(payload.to).toBe("fan@example.test");
    expect(payload.subject).toBe("Your AIBeatSync Pro plan renews on December 18");
    expect(payload.html).toContain("$45.00");
    expect(payload.html).toContain("2,500 credits");
    expect(payload.html).toContain("Hi Sam,");
    expect(payload.html).toContain("https://aibeatsync.com/pricing");
    expect(options).toEqual({ idempotencyKey: `renewal-reminder/sub_1/${RENEW_UNIX}` });
  });

  it("does not email a subscription that is set to cancel", async () => {
    const result = await sendRenewalReminder(invoice, "sub_1", stripeWith(subscription({ cancel_at_period_end: true })));
    expect(result).toBe("skipped");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("skips when nothing will be charged or the subscription is not live", () => {
    const live = { status: "active", cancel_at_period_end: false, cancel_at: null } as Stripe.Subscription;
    expect(renewalSkipReason(live, { amount_due: 0 })).toBe("nothing will be charged");
    expect(renewalSkipReason({ ...live, status: "past_due" }, { amount_due: 4500 })).toBe("subscription status past_due");
    expect(renewalSkipReason(live, { amount_due: 4500 })).toBeNull();
  });

  it("never throws when Stripe or Resend fails", async () => {
    const broken = { subscriptions: { retrieve: vi.fn(async () => { throw new Error("stripe down"); }) } } as unknown as Stripe;
    await expect(sendRenewalReminder(invoice, "sub_1", broken)).resolves.toBe("failed");

    mocks.send.mockResolvedValue({ data: null, error: { message: "rate limited" } });
    await expect(sendRenewalReminder(invoice, "sub_1", stripeWith(subscription()))).resolves.toBe("failed");
  });

  it("escapes names and builds a yearly subject", () => {
    const details = {
      planName: "Studio",
      interval: "year",
      amountCents: 79000,
      currency: "usd",
      renewsAt: new Date(RENEW_UNIX * 1000),
      credits: 60000,
      firstName: "<b>x</b>",
      manageUrl: "https://aibeatsync.com/pricing",
    };
    expect(renderRenewalReminderHtml(details)).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(renderRenewalReminderHtml(details)).toContain("(yearly)");
    expect(renewalReminderSubject(details)).toBe("Your AIBeatSync Studio plan renews on December 18");
  });
});
