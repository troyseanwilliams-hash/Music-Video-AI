// Forwards mail received by Resend (e.g. hello@freshandsaltprints.com) to a
// private inbox. Resend receives the mail (MX record on the domain), posts a
// signed `email.received` webhook here, and we forward the original message
// with Resend's receiving.forward() helper.
//
// Env:
//   RESEND_INBOUND_API_KEY          Full-access Resend key used only here (reading
//                                   received mail needs more than "Sending access");
//                                   falls back to RESEND_API_KEY
//   RESEND_INBOUND_WEBHOOK_SECRET   signing secret of the Resend webhook (whsec_...)
//   INBOUND_FORWARD_TO              where to forward, e.g. you@gmail.com
//   INBOUND_FORWARD_DOMAINS         optional, comma list; default "freshandsaltprints.com"

import { Resend } from "resend";
import { logger } from "./logger.js";

export interface InboundHeaders {
  id?: string;
  timestamp?: string;
  signature?: string;
}

export function forwardDomains(): string[] {
  return (process.env.INBOUND_FORWARD_DOMAINS || "freshandsaltprints.com")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

/** Extracts the bare address from `Name <a@b.com>` or `a@b.com`. */
export function bareAddress(value: string): string {
  const m = value.match(/<([^>]+)>/);
  return (m ? m[1] : value).trim().toLowerCase();
}

/** The first recipient on one of our forwarding domains, or null. */
export function matchingRecipient(to: string[], domains: string[]): string | null {
  for (const raw of to ?? []) {
    const addr = bareAddress(raw);
    const domain = addr.split("@")[1];
    if (domain && domains.includes(domain)) return addr;
  }
  return null;
}

export type InboundResult =
  | { status: 200; outcome: "forwarded" | "ignored" }
  | { status: 400 | 500 | 503; outcome: "bad_signature" | "failed" | "not_configured" };

/**
 * Verify and handle one Resend webhook delivery. Returns the HTTP status to
 * send back: 4xx for bad signatures (no retry), 5xx for failures Resend should
 * retry, 200 otherwise.
 */
export async function handleInboundWebhook(
  rawBody: string,
  headers: InboundHeaders,
  resendClient?: Resend,
): Promise<InboundResult> {
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET;
  const forwardTo = process.env.INBOUND_FORWARD_TO;
  const apiKey = process.env.RESEND_INBOUND_API_KEY || process.env.RESEND_API_KEY;
  if (!secret || !forwardTo || !apiKey) {
    logger.error("Inbound email forwarding is not configured");
    return { status: 503, outcome: "not_configured" };
  }
  const resend = resendClient ?? new Resend(apiKey);

  let event: ReturnType<Resend["webhooks"]["verify"]>;
  try {
    event = resend.webhooks.verify({
      payload: rawBody,
      headers: {
        id: headers.id ?? "",
        timestamp: headers.timestamp ?? "",
        signature: headers.signature ?? "",
      },
      webhookSecret: secret,
    });
  } catch (err) {
    logger.warn({ err }, "Inbound email webhook: invalid signature");
    return { status: 400, outcome: "bad_signature" };
  }

  if (event.type !== "email.received") return { status: 200, outcome: "ignored" };

  const { email_id: emailId, to, from, subject } = event.data;
  const recipient = matchingRecipient(to, forwardDomains());
  if (!recipient) {
    logger.info({ emailId, to }, "Inbound email not for a forwarding domain; ignored");
    return { status: 200, outcome: "ignored" };
  }
  // Loop guard: skip mail sent from one of our own forwarding domains (e.g. a
  // forwarded copy bouncing back). Mail from the owner's own inbox is still
  // forwarded, so a test from that address works.
  const fromDomain = bareAddress(from).split("@")[1];
  if (fromDomain && forwardDomains().includes(fromDomain)) {
    logger.info({ emailId, from }, "Inbound email from our own domain; ignored");
    return { status: 200, outcome: "ignored" };
  }

  try {
    const result = await resend.emails.receiving.forward({
      emailId,
      to: forwardTo,
      from: recipient,
    });
    if (result.error) throw result.error;
    logger.info({ emailId, recipient, subject }, "Inbound email forwarded");
    return { status: 200, outcome: "forwarded" };
  } catch (err) {
    logger.error({ err, emailId, recipient }, "Inbound email forward failed");
    return { status: 500, outcome: "failed" };
  }
}
