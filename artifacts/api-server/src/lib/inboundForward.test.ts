import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resend } from "resend";

vi.mock("./logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { bareAddress, handleInboundWebhook, matchingRecipient } from "./inboundForward.js";

function fakeResend(event: unknown, forwardResult: unknown = { data: { id: "fwd_1" }, error: null }) {
  const forward = vi.fn(async () => forwardResult);
  const verify = vi.fn(() => {
    if (event instanceof Error) throw event;
    return event;
  });
  return { client: { webhooks: { verify }, emails: { receiving: { forward } } } as unknown as Resend, forward, verify };
}

const received = (to: string[], from = "Customer <c@example.com>") => ({
  type: "email.received",
  created_at: "2026-12-11T15:00:00Z",
  data: { email_id: "em_1", to, from, subject: "Question about a print", cc: [], bcc: [], message_id: "m", created_at: "", attachments: [] },
});

describe("inbound email forwarding", () => {
  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_INBOUND_WEBHOOK_SECRET = "whsec_test";
    process.env.INBOUND_FORWARD_TO = "owner@gmail.com";
    delete process.env.INBOUND_FORWARD_DOMAINS;
  });

  it("parses addresses and matches only our domains", () => {
    expect(bareAddress("Freshwater <Hello@FreshAndSaltPrints.com>")).toBe("hello@freshandsaltprints.com");
    expect(matchingRecipient(["x@other.com", "hello@freshandsaltprints.com"], ["freshandsaltprints.com"])).toBe(
      "hello@freshandsaltprints.com",
    );
    expect(matchingRecipient(["x@other.com"], ["freshandsaltprints.com"])).toBeNull();
  });

  it("forwards mail sent to hello@ from the hello@ address", async () => {
    const r = fakeResend(received(["hello@freshandsaltprints.com"]));
    const result = await handleInboundWebhook("{}", { id: "1", timestamp: "1", signature: "s" }, r.client);
    expect(result).toEqual({ status: 200, outcome: "forwarded" });
    expect(r.forward).toHaveBeenCalledWith({ emailId: "em_1", to: "owner@gmail.com", from: "hello@freshandsaltprints.com" });
  });

  it("rejects bad signatures without forwarding", async () => {
    const r = fakeResend(new Error("bad sig"));
    expect(await handleInboundWebhook("{}", {}, r.client)).toEqual({ status: 400, outcome: "bad_signature" });
    expect(r.forward).not.toHaveBeenCalled();
  });

  it("ignores other domains, other events and loops", async () => {
    const other = fakeResend(received(["x@aibeatsync.com"]));
    expect((await handleInboundWebhook("{}", {}, other.client)).outcome).toBe("ignored");
    const sent = fakeResend({ type: "email.sent", data: {} });
    expect((await handleInboundWebhook("{}", {}, sent.client)).outcome).toBe("ignored");
    const loop = fakeResend(received(["hello@freshandsaltprints.com"], "Store <hello@freshandsaltprints.com>"));
    expect((await handleInboundWebhook("{}", {}, loop.client)).outcome).toBe("ignored");
    expect(other.forward).not.toHaveBeenCalled();
    expect(loop.forward).not.toHaveBeenCalled();
  });

  it("forwards a test sent from the owner's own inbox", async () => {
    const self = fakeResend(received(["hello@freshandsaltprints.com"], "Me <owner@gmail.com>"));
    expect((await handleInboundWebhook("{}", {}, self.client)).outcome).toBe("forwarded");
    expect(self.forward).toHaveBeenCalled();
  });

  it("asks Resend to retry when forwarding fails, and refuses when unconfigured", async () => {
    const r = fakeResend(received(["hello@freshandsaltprints.com"]), { data: null, error: { message: "boom" } });
    expect(await handleInboundWebhook("{}", {}, r.client)).toEqual({ status: 500, outcome: "failed" });
    delete process.env.INBOUND_FORWARD_TO;
    expect((await handleInboundWebhook("{}", {}, r.client)).status).toBe(503);
  });
});
