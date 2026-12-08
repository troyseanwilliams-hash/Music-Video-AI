import bcrypt from "bcrypt";
import crypto from "crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { RegisterUserBody, RegisterUserResponse, LoginUserBody, GetCurrentAuthUserResponse } from "@workspace/api-zod";
import { db, analyticsEventsTable, usersTable, creditsTable, creditGrantsTable, twoFactorTable } from "@workspace/db";
import { allowAuthAttempt, authOriginGuard, verifySecondFactor } from "../lib/twoFactor.js";
import { newEmailCode, sendEmailConfirmation } from "../lib/emailConfirmation.js";
import { eq, sql } from "drizzle-orm";
import { isDisposableEmail } from "../lib/emailPolicy.js";
import { checkSignup, turnstileSiteKey } from "../lib/signupGuard.js";
import { hasDeletedEmail, recordDeletedEmail } from "../lib/deletedEmails.js";
import { cancelSubscriptionsForClosedAccount } from "../lib/accountClosure.js";
import { getUncachableStripeClient } from "../lib/stripeClient.js";
import { maxAccountsPerIp as getMaxAccountsPerIp, signupIpWindowDays, signupIpWindowStart } from "../lib/signupLimits.js";

function isAdminEmail(email: string | null | undefined): boolean {
  return !!(process.env.ADMIN_EMAIL && email && email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase());
}

function buildUserPayload(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    profileImageUrl: user.profileImageUrl,
    subscriptionStatus: (user.subscriptionStatus ?? "none") as "trial" | "active" | "cancelled" | "none",
    trialEndsAt: user.trialEndsAt ?? null,
    isAdmin: isAdminEmail(user.email),
    emailConfirmed: !(user.emailVerificationRequired && !user.emailVerifiedAt),
  };
}
import { WELCOME_CREDITS } from "../lib/welcomeOffer.js";
import { notifyNewUser, sendWelcomeEmail } from "../lib/notifications.js";
import { processReferralSignup } from "../lib/referrals.js";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { safeReturnPath } from "../lib/safeReturnPath.js";
import { emailShell, ctaButton } from "../lib/emailTemplates.js";
import { z } from "zod";
import { Resend } from "resend";
import { and, gt, gte } from "drizzle-orm";
import {
  buildSignupCompletedEvent,
  buildSignupFailureEvent,
  getSignupAnonId,
  safeSignupAnonId,
  type SignupFailureCategory,
} from "../lib/signupAnalytics.js";
import {
  clearSession,
  getSessionId,
  createSession,
  deleteSession,
  SESSION_COOKIE,
  SESSION_TTL,
} from "../lib/auth.js";

const SALT_ROUNDS = 12;

const router: IRouter = Router();

function setSessionCookie(res: Response, sid: string) {
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

/**
 * Signup measurement is best effort for failed attempts: a failure must not
 * make the registration endpoint less reliable, while a successful account
 * always records its completion event inside the account transaction below.
 */
async function recordSignupFailure(
  req: Request,
  category: SignupFailureCategory,
  anonId: string | null,
): Promise<void> {
  try {
    await db.insert(analyticsEventsTable).values(buildSignupFailureEvent(category, anonId));
  } catch (err) {
    req.log?.warn({ err, category }, "signup failure analytics write failed (ignored)");
  }
}

router.get("/auth/user", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.json(GetCurrentAuthUserResponse.parse({ user: null }));
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  if (!user) {
    res.json(GetCurrentAuthUserResponse.parse({ user: null }));
    return;
  }
  res.json(GetCurrentAuthUserResponse.parse({ user: buildUserPayload(user) }));
});

// Public: tells the sign-up form whether to show the Cloudflare check.
router.get("/auth/signup-config", (_req: Request, res: Response) => {
  res.json({ turnstileSiteKey: turnstileSiteKey(), googleEnabled: !!googleConfig() });
});

router.post("/auth/register", async (req: Request, res: Response) => {
  const anonId = getSignupAnonId(req);
  const parsed = RegisterUserBody.safeParse(req.body);
  if (!parsed.success) {
    await recordSignupFailure(req, "validation", anonId);
    res.status(400).json({ error: "Invalid input: " + parsed.error.issues[0]?.message });
    return;
  }

  const { email, password, name, referralCode } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();

  // Bot checks: hidden field, time on the form, machine-made names and,
  // when its keys are set, Cloudflare Turnstile.
  const extra = (req.body ?? {}) as Record<string, unknown>;
  const guard = await checkSignup({
    name,
    website: extra.website,
    elapsedMs: extra.elapsedMs,
    turnstileToken: extra.turnstileToken,
    ip: req.ip,
  });
  if (!guard.ok) {
    req.log.warn({ reason: guard.reason, signupIp: req.ip }, "Registration blocked by bot check");
    await recordSignupFailure(req, "validation", anonId);
    res.status(400).json({ error: guard.message, code: "SIGNUP_CHECK_FAILED" });
    return;
  }

  if (isDisposableEmail(normalizedEmail)) {
    await recordSignupFailure(req, "validation", anonId);
    res.status(400).json({
      error: "Please use a permanent email address. Temporary inboxes can't receive your confirmation code reliably.",
      code: "DISPOSABLE_EMAIL",
    });
    return;
  }

  const existing = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    await recordSignupFailure(req, "duplicate", anonId);
    res.status(409).json({ error: "An account with that email already exists. Sign in to continue." });
    return;
  }

  const signupIp = (req.ip || "").toString().trim();
  if (await tooManyAccountsFromIp(signupIp)) {
    req.log.warn({ signupIp, email: normalizedEmail }, "Registration blocked: too many accounts from this IP");
    await recordSignupFailure(req, "rate_limited", anonId);
    res.status(429).json({ error: TOO_MANY_ACCOUNTS_MESSAGE, code: "TOO_MANY_ACCOUNTS" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const nameParts = name.trim().split(/\s+/);
  const newUserId = crypto.randomUUID();
  const confirmation = newEmailCode(newUserId);

  let user: typeof usersTable.$inferSelect;
  try {
    user = await createAccount(req, {
      id: newUserId,
      email: normalizedEmail,
      passwordHash,
      firstName: nameParts[0] ?? name.trim(),
      lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : null,
      referralCode: referralCode ?? null,
      signupIp,
      anonId,
      confirmation,
    });
  } catch (err) {
    await recordSignupFailure(req, "persistence", anonId);
    throw err;
  }

  req.log.info({ userId: user.id, email: user.email }, "User registered");

  // Best-effort admin notification of the new signup (never blocks signup).
  notifyNewUser({ id: user.id, email: user.email, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null });
  // The account is signed in straight away. Confirming the email (link or code)
  // unlocks downloads, sharing and most tools; the welcome email and referral
  // reward still wait for confirmation.
  const emailSent = await sendEmailConfirmation(user.id, normalizedEmail, confirmation.code);
  const payload = buildUserPayload(user);
  const sid = await createSession({ user: payload, authVersion: user.authVersion ?? 0 });
  setSessionCookie(res, sid);
  res.setHeader("Cache-Control", "no-store");
  res.json(RegisterUserResponse.parse({ requiresEmailVerification: false, emailSent, user: payload }));
});

const TOO_MANY_ACCOUNTS_MESSAGE =
  "We've reached the limit of new accounts from your network. If you need another account, please contact support.";

// Anti-abuse: cap new accounts per client IP within a rolling window, so a
// shared network is not locked out forever. req.ip is the real client (trust
// proxy is enabled). Tune with MAX_ACCOUNTS_PER_IP (0 = off) and
// SIGNUP_IP_WINDOW_DAYS.
async function tooManyAccountsFromIp(signupIp: string): Promise<boolean> {
  const maxAccountsPerIp = getMaxAccountsPerIp();
  if (!signupIp || maxAccountsPerIp <= 0) return false;
  const priorFromIp = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(
      eq(usersTable.signupIp, signupIp),
      gte(usersTable.createdAt, signupIpWindowStart(Date.now(), signupIpWindowDays())),
    ))
    .limit(maxAccountsPerIp);
  return priorFromIp.length >= maxAccountsPerIp;
}

interface NewAccount {
  id: string;
  email: string;
  passwordHash: string | null;
  firstName: string;
  lastName: string | null;
  profileImageUrl?: string | null;
  referralCode: string | null;
  signupIp: string;
  anonId: string | null;
  /** Email sign-ups confirm later with this code; Google sign-ups are confirmed already. */
  confirmation: { hash: string; expiresAt: Date } | null;
  source?: "google";
}

/**
 * Creates the account, its one-time welcome grant and the signup completion
 * event in one transaction. A returning address (its account was closed) does
 * not get the welcome credits again.
 */
async function createAccount(req: Request, a: NewAccount): Promise<typeof usersTable.$inferSelect> {
  // Fails open: if the ledger is unreachable (e.g. the table has not been
  // pushed yet) signup must keep working, so we log and grant as before.
  let returningAddress = false;
  try {
    returningAddress = await hasDeletedEmail(db, a.email);
  } catch (err) {
    req.log.error({ err }, "Deleted-email ledger lookup failed; granting welcome credits");
  }
  const welcomeAmount = returningAddress ? 0 : WELCOME_CREDITS;
  const [user] = await db.transaction(async (tx) => {
    const created = await tx
      .insert(usersTable)
      .values({
        id: a.id,
        email: a.email,
        passwordHash: a.passwordHash,
        firstName: a.firstName,
        lastName: a.lastName,
        ...(a.profileImageUrl ? { profileImageUrl: a.profileImageUrl } : {}),
        ...(a.confirmation
          ? {
              emailVerificationRequired: true,
              emailVerificationHash: a.confirmation.hash,
              emailVerificationExpiresAt: a.confirmation.expiresAt,
              emailVerificationSentAt: new Date(),
              pendingReferralCode: a.referralCode,
            }
          : { emailVerificationRequired: true, emailVerifiedAt: new Date() }),
        // Retain the internal Editor access window, independently of welcome credits.
        subscriptionStatus: "trial",
        trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        lastLoginAt: new Date(),
        signupIp: a.signupIp || null,
      })
      .returning();
    const createdUser = created[0];
    if (!createdUser) {
      throw new Error("Registration did not create an account");
    }

    // Grant exactly once on account creation, in the same transaction. A
    // duplicate email fails its unique constraint and rolls everything back;
    // login and lazy credits-row creation cannot grant this offer.
    await tx.insert(creditsTable).values({
      id: crypto.randomUUID(),
      userId: createdUser.id,
      creditsRemaining: welcomeAmount,
      welcomeCredits: welcomeAmount,
    });
    if (welcomeAmount > 0) {
      await tx.insert(creditGrantsTable).values({
        id: crypto.randomUUID(),
        userId: createdUser.id,
        source: "trial",
        creditsGranted: welcomeAmount,
      });
    }

    // The event id is derived from this opaque new user id. The primary key
    // plus onConflictDoNothing makes retries idempotent and this insert is
    // committed/rolled back with the account itself.
    await tx
      .insert(analyticsEventsTable)
      .values(
        buildSignupCompletedEvent(createdUser.id, {
          anonId: a.anonId,
          source: a.referralCode ? "referral" : "direct",
        }),
      )
      .onConflictDoNothing();

    return [createdUser];
  });
  return user!;
}

router.post("/auth/login", authOriginGuard, async (req: Request, res: Response) => {
  const parsed = LoginUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const { email, password, code } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  if (!(await allowAuthAttempt(`login-ip:${req.ip}`, 100)) ||
      !(await allowAuthAttempt(`login-account:${normalizedEmail}`, 30))) {
    res.status(429).json({ error: "Too many sign-in attempts. Please wait 15 minutes before trying again." });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.email, normalizedEmail)).for("update");
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return { status: 401, body: { error: "Invalid email or password" } };
    }
    if (user.isDisabled) return { status: 403, body: { error: "This account has been disabled." } };
    // Unconfirmed accounts sign in too; confirming unlocks downloads and most tools.
    const [mfa] = await tx.select().from(twoFactorTable).where(eq(twoFactorTable.userId, user.id));
    if (mfa?.enabled) {
      if (!code) return { status: 200, body: { requiresTwoFactor: true } };
      if (!(await verifySecondFactor(tx, user.id, code))) {
        return { status: 401, body: { error: "Invalid or already-used code. Try a new authenticator code or an unused recovery code." } };
      }
    }
    const payload = buildUserPayload(user);
    const sid = await createSession({ user: payload, authVersion: user.authVersion }, tx);
    await tx.update(usersTable).set({ lastLoginAt: new Date() }).where(eq(usersTable.id, user.id));
    return { status: 200, body: GetCurrentAuthUserResponse.parse({ user: payload }), sid };
  });
  if (result.sid) setSessionCookie(res, result.sid);
  res.status(result.status).json(result.body);
});

const APP_URL = process.env.APP_URL ?? "https://aibeatsync.com";
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Always responds 200 (no account enumeration). If the account exists, emails
// a one-hour reset link.
router.post("/auth/forgot-password", async (req: Request, res: Response) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A valid email is required" });
    return;
  }
  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  res.json({ ok: true }); // respond immediately, do the work after

  try {
    const [user] = await db
      .select({ id: usersTable.id, email: usersTable.email })
      .from(usersTable)
      .where(eq(usersTable.email, normalizedEmail))
      .limit(1);
    if (!user) return;

    const token = crypto.randomBytes(32).toString("hex");
    await db
      .update(usersTable)
      .set({
        passwordResetToken: hashResetToken(token),
        passwordResetExpires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      })
      .where(eq(usersTable.id, user.id));

    if (!process.env.RESEND_API_KEY) {
      req.log.warn("RESEND_API_KEY not set — reset email skipped");
      return;
    }
    const resetUrl = `${APP_URL}/reset-password?token=${token}`;
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "AIBeatSync <notifications@aibeatsync.com>",
      to: user.email!,
      subject: "Reset your AIBeatSync password",
      html: emailShell(
        `
          <h1 style="font-size:22px;margin:0 0 12px">Reset your password 🔐</h1>
          <p style="font-size:15px;line-height:1.6;color:#333;margin:0 0 8px">
            We received a request to reset your AIBeatSync password. This link expires in <strong>1 hour</strong>.
          </p>
          ${ctaButton(resetUrl, "Choose a new password →")}
          <p style="font-size:13px;line-height:1.6;color:#666;margin:0">
            If you didn't request this, you can safely ignore this email — your password won't change.
          </p>
        `,
      ),
    });
    req.log.info({ userId: user.id }, "Password reset email sent");
  } catch (err) {
    req.log.error({ err }, "Failed to process forgot-password");
  }
});

router.post("/auth/reset-password", async (req: Request, res: Response) => {
  const parsed = z
    .object({ token: z.string().min(32), password: z.string().min(8) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Token and a password of at least 8 characters are required" });
    return;
  }

  const [user] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.passwordResetToken, hashResetToken(parsed.data.token)),
        gt(usersTable.passwordResetExpires, new Date()),
      ),
    )
    .limit(1);

  if (!user) {
    res.status(400).json({ error: "This reset link is invalid or has expired. Please request a new one." });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, SALT_ROUNDS);
  await db
    .update(usersTable)
    .set({ passwordHash, passwordResetToken: null, passwordResetExpires: null, authVersion: sql`${usersTable.authVersion} + 1` })
    .where(and(eq(usersTable.id, user.id), eq(usersTable.passwordResetToken, hashResetToken(parsed.data.token)), gt(usersTable.passwordResetExpires, new Date())));

  req.log.info({ userId: user.id }, "Password reset completed");
  res.json({ ok: true });
});

// Update profile (display name). Writes existing users columns — no schema change.
router.patch("/auth/profile", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = z
    .object({
      firstName: z.string().trim().max(60).optional(),
      lastName: z.string().trim().max(60).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid name" });
    return;
  }
  await db
    .update(usersTable)
    .set({
      ...(parsed.data.firstName !== undefined ? { firstName: parsed.data.firstName || null } : {}),
      ...(parsed.data.lastName !== undefined ? { lastName: parsed.data.lastName || null } : {}),
    })
    .where(eq(usersTable.id, req.user.id));
  res.json({ ok: true });
});

// Account preferences (currently just the render-finished email opt-out).
router.patch("/auth/preferences", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = z.object({ notifyOnComplete: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "notifyOnComplete (boolean) is required" });
    return;
  }
  await db
    .update(usersTable)
    .set({ notifyOnComplete: parsed.data.notifyOnComplete })
    .where(eq(usersTable.id, req.user.id));
  res.json({ ok: true, notifyOnComplete: parsed.data.notifyOnComplete });
});

router.get("/auth/preferences", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const [user] = await db
    .select({ notifyOnComplete: usersTable.notifyOnComplete })
    .from(usersTable)
    .where(eq(usersTable.id, req.user.id))
    .limit(1);
  res.json({ notifyOnComplete: user?.notifyOnComplete ?? true });
});

// DELETE /api/auth/account — self-service account closure. Requires the
// current password as confirmation.
//
// This is a SOFT close, not a hard delete — matching how individual videos
// already work in this app (DELETE /videos/:id marks deletedAt rather than
// removing the row/files; see routes/videos.ts). usersTable.id cascades
// via onDelete: "cascade" into videos, soundtracks, credits, referrals,
// support tickets, and promo redemptions — a hard delete here would wipe
// all of that, including financial/audit records and other users' referral
// history that shouldn't disappear just because this account closed. So
// instead: disable login, clear the password hash so it can never succeed
// even if isDisabled were bypassed, and scrub the directly-identifying
// fields (email, name). Content stays in place, same as a soft-deleted
// video — an admin/auto-purge process is the right place to actually
// remove it later, not this endpoint.
//
// Closing the account also cancels every Stripe subscription that could still
// bill it, so a closed account is never charged again. If Stripe can't confirm
// the cancellation, the account stays open and the user is asked to try again.
const deleteAccountBodySchema = z.object({
  password: z.string().min(1, "Enter your password to confirm"),
});

router.delete("/auth/account", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = deleteAccountBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Password confirmation is required" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "Account not found" });
    return;
  }
  const validPassword = user.passwordHash ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!validPassword) {
    res.status(401).json({ error: "Incorrect password" });
    return;
  }

  // Stop billing first. If this fails the account stays open, so the person
  // can retry instead of being left with a closed account that still charges.
  if (user.stripeCustomerId || user.stripeSubscriptionId) {
    try {
      const stripe = await getUncachableStripeClient();
      const canceled = await cancelSubscriptionsForClosedAccount(stripe, user);
      if (canceled.length > 0) {
        req.log.info({ userId: user.id, canceled }, "Canceled subscriptions on account closure");
      }
    } catch (err) {
      req.log.error({ err, userId: user.id }, "Could not cancel subscription on account closure");
      res.status(502).json({
        error: "We couldn't cancel your subscription, so your account is still open. Please try again in a few minutes or contact support.",
        code: "SUBSCRIPTION_CANCEL_FAILED",
      });
      return;
    }
  }

  // Remember the address BEFORE it is scrubbed, so re-registering it cannot
  // claim the welcome credits a second time. Fails open: a ledger problem must
  // never stop a user from closing their account (it is logged for follow-up).
  if (user.email) {
    try {
      await recordDeletedEmail(db, user.email);
    } catch (err) {
      req.log.error({ err, userId: user.id }, "Could not record deleted email in ledger");
    }
  }

  await db
    .update(usersTable)
    .set({
      isDisabled: true,
      email: null,
      passwordHash: null,
      firstName: null,
      lastName: null,
      profileImageUrl: null,
      passwordResetToken: null,
      passwordResetExpires: null,
      stripeSubscriptionId: null,
      subscriptionStatus: "cancelled",
    })
    .where(eq(usersTable.id, req.user.id));

  req.log.info({ userId: req.user.id }, "Account closed by user (self-service)");

  const sid = getSessionId(req);
  await clearSession(res, sid);
  res.status(204).end();
});

router.get("/logout", async (req: Request, res: Response) => {
  const sid = getSessionId(req);
  await clearSession(res, sid);
  res.redirect("/");
});

router.post("/mobile-auth/logout", async (req: Request, res: Response) => {
  const sid = getSessionId(req);
  if (sid) await deleteSession(sid);
  res.json({ success: true });
});

// ── Sign in with Google ─────────────────────────────────────────────────────
// Shown only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. Google
// proves the person owns the email, so these accounts are confirmed already.

const GOOGLE_STATE_COOKIE = "g_oauth";
const GOOGLE_COOKIE_PATH = "/api/auth/google";

function googleConfig(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

const googleRedirectUri = () => `${APP_URL}/api/auth/google/callback`;

interface GoogleState { state: string; v: string; r: string; ref: string | null; anon: string | null }

function stateSecret(): string {
  const key = process.env.SESSION_SECRET;
  if (!key) throw new Error("Session signing is not configured");
  return key;
}

function signGoogleState(data: GoogleState): string {
  const body = Buffer.from(JSON.stringify(data)).toString("base64url");
  const mac = crypto.createHmac("sha256", stateSecret()).update(`google-oauth:v1:${body}`).digest("base64url");
  return `${body}.${mac}`;
}

function readGoogleState(cookie: unknown): GoogleState | null {
  if (typeof cookie !== "string") return null;
  const [body, mac] = cookie.split(".");
  if (!body || !mac) return null;
  const expected = crypto.createHmac("sha256", stateSecret()).update(`google-oauth:v1:${body}`).digest();
  const actual = Buffer.from(mac, "base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as GoogleState;
    return typeof data.state === "string" && typeof data.v === "string" ? { ...data, r: safeReturnPath(data.r) } : null;
  } catch {
    return null;
  }
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function withParam(path: string, key: string, value: string): string {
  const url = new URL(path, "https://aibeatsync.com");
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

router.get("/auth/google", async (req: Request, res: Response) => {
  const cfg = googleConfig();
  if (!cfg) return void res.status(404).json({ error: "Google sign-in is not set up." });
  const client = new OAuth2Client(cfg.id, cfg.secret, googleRedirectUri());
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const state = crypto.randomBytes(24).toString("base64url");
  const ref = typeof req.query.ref === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(req.query.ref) ? req.query.ref : null;
  res.cookie(GOOGLE_STATE_COOKIE, signGoogleState({
    state, v: codeVerifier, r: safeReturnPath(req.query.returnTo), ref, anon: safeSignupAnonId(req.query.anon),
  }), { httpOnly: true, secure: true, sameSite: "lax", path: GOOGLE_COOKIE_PATH, maxAge: 10 * 60_000 });
  res.redirect(302, client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: "select_account",
  }));
});

router.get("/auth/google/callback", async (req: Request, res: Response) => {
  const cfg = googleConfig();
  const saved = readGoogleState(req.cookies?.[GOOGLE_STATE_COOKIE]);
  res.clearCookie(GOOGLE_STATE_COOKIE, { httpOnly: true, secure: true, sameSite: "lax", path: GOOGLE_COOKIE_PATH });
  const fail = (why: string) => res.redirect(302, withParam(saved ? `/login?returnTo=${encodeURIComponent(saved.r)}` : "/login", "google", why));
  if (!cfg) return void fail("off");
  if (typeof req.query.error === "string") return void fail("cancelled");
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!saved || !code || !sameString(state, saved.state)) return void fail("expired");
  if (!(await allowAuthAttempt(`google-ip:${req.ip}`, 60))) return void fail("busy");

  let profile: { email?: string; email_verified?: boolean; given_name?: string; family_name?: string; name?: string; picture?: string } | undefined;
  try {
    const client = new OAuth2Client(cfg.id, cfg.secret, googleRedirectUri());
    const { tokens } = await client.getToken({ code, codeVerifier: saved.v });
    if (!tokens.id_token) throw new Error("Google returned no ID token");
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: cfg.id });
    profile = ticket.getPayload();
  } catch (err) {
    req.log.warn({ err }, "Google sign-in could not be verified");
    return void fail("failed");
  }
  if (!profile?.email || profile.email_verified !== true) return void fail("unverified");
  const email = profile.email.toLowerCase().trim();

  let [user] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
  let isNew = false;
  if (user) {
    if (user.isDisabled) return void fail("disabled");
    const [mfa] = await db.select({ enabled: twoFactorTable.enabled }).from(twoFactorTable).where(eq(twoFactorTable.userId, user.id));
    // Google must not skip an authenticator code the person turned on.
    if (mfa?.enabled) return void fail("two_step");
    const unconfirmed = user.emailVerificationRequired && !user.emailVerifiedAt;
    // An unconfirmed account may have been opened by someone else with this
    // address. Google proves ownership, so the address's owner takes it over:
    // its password is cleared and any other sessions end.
    const [updated] = await db.update(usersTable).set({
      lastLoginAt: new Date(),
      ...(unconfirmed ? {
        emailVerifiedAt: new Date(), emailVerificationHash: null, emailVerificationExpiresAt: null, pendingReferralCode: null,
        passwordHash: null, authVersion: sql`${usersTable.authVersion} + 1`,
      } : {}),
    }).where(eq(usersTable.id, user.id)).returning();
    if (unconfirmed) {
      sendWelcomeEmail({ id: user.id, email: user.email, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null });
      if (user.pendingReferralCode) await processReferralSignup(user.pendingReferralCode, user.id);
    }
    user = updated ?? user;
  } else {
    const signupIp = (req.ip || "").toString().trim();
    if (await tooManyAccountsFromIp(signupIp)) return void fail("limit");
    try {
      user = await createAccount(req, {
        id: crypto.randomUUID(),
        email,
        passwordHash: null,
        firstName: (profile.given_name || profile.name?.split(/\s+/)[0] || email.split("@")[0] || "Friend").slice(0, 100),
        lastName: profile.family_name?.slice(0, 100) ?? null,
        profileImageUrl: profile.picture ?? null,
        referralCode: saved.ref,
        signupIp,
        anonId: saved.anon,
        confirmation: null,
      });
    } catch (err) {
      req.log.error({ err }, "Google sign-up could not create the account");
      return void fail("failed");
    }
    isNew = true;
    req.log.info({ userId: user.id, email: user.email }, "User registered with Google");
    notifyNewUser({ id: user.id, email: user.email, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null });
    sendWelcomeEmail({ id: user.id, email: user.email, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null });
    if (saved.ref) await processReferralSignup(saved.ref, user.id);
  }

  const payload = buildUserPayload(user);
  const sid = await createSession({ user: payload, authVersion: user.authVersion ?? 0 });
  setSessionCookie(res, sid);
  res.setHeader("Cache-Control", "no-store");
  res.redirect(302, isNew ? withParam(saved.r, "signup", "google") : saved.r);
});

export default router;
