import { metaCompleteRegistration } from "@/lib/metaPixel";
import { useEffect, useMemo, useRef, useState } from "react";
import { TurnstileBox } from "@/components/TurnstileBox";
import { Link, useLocation } from "wouter";
import { isAuthTransportError, useAuth } from "@/hooks/useAuth";
import { useSEO } from "@/hooks/useSEO";
import { EmailConfirmation } from "@/components/EmailConfirmation";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Music2, Eye, EyeOff, CheckCircle2, Gift } from "lucide-react";
import { motion } from "framer-motion";
import { FREE_OFFER_COPY } from "@/lib/freeOffer";
import { track, trackEvent } from "@/lib/analytics";
import {
  AUTH_REGISTER_DEFAULT_DESTINATION,
  buildAuthUrl,
  getAuthCrossLinkDestination,
  getAuthIntent,
} from "@/lib/authIntent";

type SignupValidationCategory =
  | "name_required"
  | "name_too_long"
  | "email_required"
  | "email_invalid"
  | "password_mismatch"
  | "password_too_short";

export default function Register() {
  const { register, login } = useAuth();
  const [location, setLocation] = useLocation();
  const authLocation =
    location.includes("?")
      ? location
      : typeof window !== "undefined"
        ? window.location.search
        : location;
  const authIntent = useMemo(
    () => getAuthIntent(authLocation, AUTH_REGISTER_DEFAULT_DESTINATION),
    [authLocation],
  );
  const referralCode = authIntent.referralCode;
  // Coming from a video card they've already built.
  const fromCard = authIntent.returnTo.startsWith("/holiday-card");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [emailSent, setEmailSent] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bot checks: when the form opened, a hidden field people never fill, and
  // Cloudflare's check when the site has its keys.
  const openedAt = useRef(Date.now());
  const [website, setWebsite] = useState("");
  const [turnstileKey, setTurnstileKey] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/auth/signup-config", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && typeof d?.turnstileSiteKey === "string" && d.turnstileSiteKey) setTurnstileKey(d.turnstileSiteKey); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const passwordStrong = password.length >= 8;

  useSEO({
    title: "Create your account",
    description: `${FREE_OFFER_COPY.short} ${FREE_OFFER_COPY.example} ${FREE_OFFER_COPY.expiry} ${FREE_OFFER_COPY.credits}`,
    canonical: "/register",
    noindex: true,
  });

  function validationFailure(
    category: SignupValidationCategory,
    message: string,
  ): void {
    track("signup_validation_failed", { category });
    setError(message);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSuccess(false);

    if (!name.trim()) {
      validationFailure("name_required", "Enter your full name to continue.");
      return;
    }
    if (name.trim().length > 100) {
      validationFailure("name_too_long", "Your name must be 100 characters or fewer.");
      return;
    }
    if (!email.trim()) {
      validationFailure("email_required", "Enter your email address to continue.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      validationFailure("email_invalid", "Enter a valid email address.");
      return;
    }
    if (password !== confirmPassword) {
      validationFailure("password_mismatch", "Passwords don't match.");
      return;
    }
    if (password.length < 8) {
      validationFailure("password_too_short", "Password must be at least 8 characters.");
      return;
    }
    if (turnstileKey && !turnstileToken) {
      setError("Please wait a moment for the quick check above the button to finish, then try again.");
      return;
    }

    setIsSubmitting(true);
    trackEvent("signup_started", { has_referral: Boolean(referralCode) });
    try {
      const result = await register(name.trim(), email.trim(), password, referralCode ?? undefined, {
        website,
        elapsedMs: Date.now() - openedAt.current,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      metaCompleteRegistration();
      // Account creation is tracked authoritatively by the server. Keep the
      // selected plan as an explicit next step; never start checkout here.
      setIsSuccess(true);
      setConfirmPassword("");
      if (!result || result.signedIn) {
        // Straight in: they confirm their email later, when they download or share.
        setPassword("");
        setLocation(authIntent.returnTo);
        return;
      }
      setEmailSent(result.emailSent);
    } catch (err) {
      if (isAuthTransportError(err)) {
        track("signup_transport_failed", { category: "network" });
        setError(err.message);
      } else {
        // HTTP failures are tracked authoritatively by the server. Do not emit
        // a second client-side failure event for the same response.
        setError(err instanceof Error ? err.message : "Registration failed");
      }
      // A Turnstile token works once: get a fresh one for the next try.
      if (turnstileKey) setTurnstileReset((n) => n + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (emailSent !== null) return <EmailConfirmation
    email={email.trim()}
    emailSent={emailSent}
    knownPassword={password}
    onVerified={async () => {
      const result = await login(email.trim(), password);
      setPassword("");
      if (result.requiresEmailVerification || result.requiresTwoFactor) throw new Error("Sign in to continue");
      setLocation(authIntent.returnTo);
    }}
    onBack={() => setLocation(buildAuthUrl("/login", authIntent))}
  />;

  return (
    <div className="min-h-[calc(100dvh-4rem)] flex items-center justify-center relative px-4 sm:px-6 py-6 sm:py-12">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/8 rounded-full blur-[140px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-sm relative z-10"
      >
        {/* Logo */}
        <div className="flex items-center gap-2 mb-5 sm:mb-8">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-electric shadow-glow">
            <Music2 className="h-4 w-4 text-white" />
          </div>
          <span className="font-bold text-lg">AIBeatSync</span>
        </div>

        <div className="mb-5 sm:mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2">{fromCard ? "One last step" : "Create your account"}</h1>
          {fromCard && <p className="text-sm mb-2" data-testid="text-register-card">Make your free account and we'll create your card right away. Your photos and message are saved.</p>}
          <p className="text-muted-foreground text-sm">{FREE_OFFER_COPY.short} {FREE_OFFER_COPY.example} {FREE_OFFER_COPY.expiry}</p>
          <p className="text-muted-foreground text-xs mt-2">{FREE_OFFER_COPY.paid}</p>
          <details className="text-muted-foreground text-xs mt-2">
            <summary className="cursor-pointer hover:text-foreground">Credit details</summary>
            <p className="mt-2">{FREE_OFFER_COPY.music} {FREE_OFFER_COPY.trialExtras} {FREE_OFFER_COPY.afterTrial} {FREE_OFFER_COPY.credits}</p>
          </details>
        </div>

        {referralCode && (
          <div className="mb-6 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm" data-testid="banner-referral">
            <Gift className="h-4 w-4 text-primary shrink-0" />
            <span>You were invited. {FREE_OFFER_COPY.referral}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" aria-busy={isSubmitting}>
          <GoogleSignInButton returnTo={authIntent.returnTo} referralCode={referralCode} where="register" />
          <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
            <label htmlFor="abs-hp-x7">Leave this empty</label>
            <input id="abs-hp-x7" name="abs-hp-x7" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">Full name</Label>
            <Input
              id="name"
              type="text"
              placeholder="Jane Smith"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
              aria-invalid={Boolean(error && !name.trim())}
              className="h-11"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              aria-invalid={Boolean(error && !email.trim())}
              className="h-11"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                className="h-11 pr-10"
                aria-describedby="password-requirement"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-controls="password confirmPassword"
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {password.length > 0 && (
              <div id="password-requirement" className="flex items-center gap-1.5 text-xs">
                <CheckCircle2 className={`h-3.5 w-3.5 ${passwordStrong ? "text-green-500" : "text-muted-foreground/40"}`} />
                <span className={passwordStrong ? "text-green-500" : "text-muted-foreground/60"}>
                  At least 8 characters
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm password</Label>
            <Input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="h-11"
              aria-label="Confirm password"
            />
          </div>

          {error && (
            <p
              id="signup-error"
              role="alert"
              aria-live="assertive"
             className="text-sm break-words text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          {turnstileKey && <TurnstileBox siteKey={turnstileKey} onToken={setTurnstileToken} resetKey={turnstileReset} />}

          <Button
            type="submit"
            size="lg"
             disabled={isSubmitting || isSuccess}
            aria-describedby={error ? "signup-error" : undefined}
            className="w-full h-12 text-base font-semibold bg-gradient-electric text-white shadow-glow hover:opacity-90 transition-opacity border-0"
          >
             {isSubmitting ? (
               <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating account…</>
            ) : (
              "Create account"
            )}
          </Button>
          <p role="status" aria-live="polite" className={isSuccess ? "text-sm text-green-500" : "sr-only"}>
            {isSuccess ? "Account created. Taking you to your project…" : isSubmitting ? "Creating your account. Please wait." : ""}
          </p>
        </form>

        <p className="text-center text-sm text-muted-foreground mt-6">
          Already have an account?{" "}
          <Link
            href={buildAuthUrl("/login", {
              returnTo: getAuthCrossLinkDestination(authLocation, authIntent),
              plan: authIntent.plan ?? undefined,
              interval: authIntent.interval ?? undefined,
              topupId: authIntent.topupId ?? undefined,
              referralCode,
              continueCheckout: authIntent.continueCheckout,
            })}
            className="text-primary hover:underline font-medium"
          >
            Sign in
          </Link>
        </p>

        <p className="text-center text-xs text-muted-foreground/60 mt-4">
          By creating an account, you agree to our{" "}
          <Link href="/terms" className="underline underline-offset-2 hover:text-muted-foreground">Terms of Service</Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-muted-foreground">Privacy Policy</Link>.
        </p>
      </motion.div>
    </div>
  );
}
