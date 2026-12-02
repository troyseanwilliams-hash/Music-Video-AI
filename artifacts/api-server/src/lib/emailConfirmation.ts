import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { ctaButton, emailShell } from "./emailTemplates.js";
import { logger } from "./logger.js";

// New accounts can use the site before confirming, so the code has to last
// until they want to download or share: a day. Codes are 8 digits and
// guesses are rate-limited per account and per IP.
export const EMAIL_CODE_TTL = 24 * 60 * 60_000;
export const EMAIL_RESEND_COOLDOWN = 60_000;

export function emailCodeHash(userId: string, code: string): string {
  const key = process.env.SESSION_SECRET;
  if (!key) throw new Error("Email verification signing is not configured");
  return createHmac("sha256", key).update(`email-confirmation:v1:${userId}:${code}`).digest("hex");
}

export function newEmailCode(userId: string) {
  const code = randomInt(0, 100_000_000).toString().padStart(8, "0");
  return { code, hash: emailCodeHash(userId, code), expiresAt: new Date(Date.now() + EMAIL_CODE_TTL) };
}

export function matchesEmailCode(userId: string, code: string, hash: string): boolean {
  if (!/^\d{8}$/.test(code)) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = Buffer.from(emailCodeHash(userId, code), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Security mail: no unsubscribe links, no login links, no code in logs.
// An explicit false lets the UI offer recovery instead of claiming delivery.
export async function sendEmailConfirmation(userId: string, email: string, code: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) {
    logger.error({ userId }, "Email confirmation service is not configured");
    return false;
  }
  // The link works only for the signed-in account the code belongs to.
  const link = `${process.env.APP_URL ?? "https://aibeatsync.com"}/confirm-email?code=${code}`;
  try {
    const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: email,
      subject: "Confirm your AIBeatSync email address",
      text: `Confirm your AIBeatSync email to download and share what you make: ${link}\n\nOr enter this code on AIBeatSync: ${code}\n\nThe code expires in 24 hours. If you did not create this account, ignore this email. Never share this code.`,
      html: emailShell(`<h1 style="font-size:22px">Confirm your email address</h1><p>Confirm your email to download and share what you make on AIBeatSync.</p>${ctaButton(link, "Confirm my email")}<p>Or enter this code on AIBeatSync:</p><p style="font-size:30px;font-weight:bold;letter-spacing:5px">${code}</p><p>The link and code expire in 24 hours. If you did not create this account, ignore this email. Never share this code.</p>`),
    });
    if (error || !data?.id) {
      logger.error({ userId }, "Email confirmation delivery was rejected");
      return false;
    }
    return true;
  } catch {
    logger.error({ userId }, "Email confirmation delivery failed");
    return false;
  }
}
