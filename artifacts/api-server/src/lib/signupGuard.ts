import { logger } from "./logger.js";

/**
 * Bot checks for the sign-up form. Bots were creating accounts with
 * random-letter names and strangers' addresses so the site would email them.
 *
 * - A hidden "website" field people never see (bots fill every field).
 * - The form must have been open for a few seconds.
 * - Names that look machine-made ("Ot8ltIreV0", "vyhsUspPRPjnxUsJNtj").
 * - Cloudflare Turnstile, switched on by setting TURNSTILE_SITE_KEY and
 *   TURNSTILE_SECRET_KEY. Without those keys the other checks still run.
 */

export const MIN_FORM_MS = 2500;

export interface SignupGuardInput {
  name: string;
  website?: unknown;
  elapsedMs?: unknown;
  turnstileToken?: unknown;
  ip?: string;
}

export type SignupGuardResult =
  | { ok: true }
  | { ok: false; reason: "honeypot" | "too_fast" | "no_timer" | "name" | "turnstile"; message: string };

const RETRY = "Something went wrong checking the form. Please refresh the page and try again.";

/** Single-word names that look generated: long, mixed case, with digits or scattered capitals. */
export function looksGeneratedName(raw: string): boolean {
  const name = raw.trim();
  if (/\s/.test(name) || name.length < 10) return false;
  if (!/^[A-Za-z0-9]+$/.test(name)) return false;
  const hasUpper = /[A-Z]/.test(name);
  const hasLower = /[a-z]/.test(name);
  if (!hasUpper || !hasLower) return false;
  const innerCaps = (name.slice(1).match(/[A-Z]/g) ?? []).length;
  return innerCaps >= 3 || /\d/.test(name);
}

export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}

function turnstileSecret(): string | null {
  return process.env.TURNSTILE_SECRET_KEY?.trim() || null;
}

async function verifyTurnstile(token: string, ip?: string): Promise<boolean | "unreachable"> {
  const secret = turnstileSecret();
  if (!secret) return true;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    return data?.success === true;
  } catch (err) {
    logger.error({ err }, "Turnstile check could not be reached; allowing sign-up");
    return "unreachable";
  }
}

export async function checkSignup(input: SignupGuardInput): Promise<SignupGuardResult> {
  if (typeof input.website === "string" && input.website.trim() !== "") {
    return { ok: false, reason: "honeypot", message: RETRY };
  }
  const elapsed = typeof input.elapsedMs === "number" && Number.isFinite(input.elapsedMs) ? input.elapsedMs : null;
  if (elapsed === null) return { ok: false, reason: "no_timer", message: RETRY };
  if (elapsed < MIN_FORM_MS) return { ok: false, reason: "too_fast", message: RETRY };
  if (looksGeneratedName(input.name)) {
    return {
      ok: false,
      reason: "name",
      message: "Please enter your real name, for example Jane Smith.",
    };
  }
  if (turnstileSecret() && turnstileSiteKey()) {
    const token = typeof input.turnstileToken === "string" ? input.turnstileToken.trim() : "";
    if (!token) {
      return { ok: false, reason: "turnstile", message: "Please complete the quick check above the button, then try again." };
    }
    const verified = await verifyTurnstile(token, input.ip);
    if (verified === false) {
      return { ok: false, reason: "turnstile", message: "The quick check didn't pass. Please try it again." };
    }
  }
  return { ok: true };
}
