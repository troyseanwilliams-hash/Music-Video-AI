import type { NextFunction, Request, Response } from "express";

/**
 * New accounts are signed in straight after sign-up, before they confirm their
 * email. Until they confirm, they can make a video card, manage their account
 * and pay; every other change (AI generations, publishing, imports) waits for
 * confirmation. Mounted on /api after authMiddleware, so paths here are
 * relative to /api.
 */
const ALLOWED_PREFIXES = [
  "/auth/",            // sign out, confirm email, profile, password, two-step sign-in
  "/mobile-auth/",
  "/analytics/",
  "/holiday/",         // card music, ready-made voices, recording captions
  "/storage/uploads/", // card photos and recordings
  "/narrations",       // a card's AI voice
  "/billing/",
  "/gifts/",
  "/promo/",
  "/suite/checkout",
  "/suite/portal",
  "/email/",           // unsubscribe / resubscribe
  "/support",
  "/partners/apply",
  "/studio/projects",  // saving an editor draft
];

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const EMAIL_CONFIRMATION_REQUIRED = "EMAIL_CONFIRMATION_REQUIRED";

/** Whether an unconfirmed account may make this request. */
export function allowedBeforeConfirmation(method: string, path: string, body: unknown): boolean {
  if (SAFE_METHODS.has(method)) return true;
  // Deleting your own things and likes change nothing anyone else sees.
  if (method === "DELETE" || /\/like$/.test(path)) return true;
  if (/^\/jobs\/[^/]+\/cancel$/.test(path)) return true;
  if (/^\/videos\/[^/]+\/title$/.test(path)) return true;
  // The card itself renders through the studio; other studio renders wait.
  if (path === "/studio/render") {
    const card = (body as { holidayCard?: unknown } | null | undefined)?.holidayCard;
    return !!card && typeof card === "object";
  }
  return ALLOWED_PREFIXES.some((p) => path === p.replace(/\/$/, "") || path.startsWith(p));
}

export function emailConfirmGate(req: Request, res: Response, next: NextFunction) {
  const user = req.user as ({ emailConfirmed?: boolean } & object) | undefined;
  if (!user || user.emailConfirmed !== false) return next();
  if (allowedBeforeConfirmation(req.method, req.path, req.body)) return next();
  res.status(403).json({
    error: "Confirm your email to use this. Open the link we emailed you, or enter its code at aibeatsync.com/confirm-email.",
    code: EMAIL_CONFIRMATION_REQUIRED,
  });
}
