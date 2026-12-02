import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";

let googleEnabledCache: Promise<boolean> | null = null;
function googleEnabled(): Promise<boolean> {
  googleEnabledCache ??= fetch("/api/auth/signup-config", { credentials: "include" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.googleEnabled === true)
    .catch(() => false);
  return googleEnabledCache;
}

function anonId(): string | null {
  try {
    const v = window.localStorage.getItem("bv-anon")?.trim() ?? "";
    return /^[a-zA-Z0-9-]{1,64}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** "Continue with Google": shown only when the site has Google sign-in keys. */
export function GoogleSignInButton({ returnTo, referralCode, where }: { returnTo: string; referralCode?: string | null; where: "login" | "register" }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    void googleEnabled().then((on) => { if (live) setEnabled(on); });
    return () => { live = false; };
  }, []);
  if (!enabled) return null;

  const params = new URLSearchParams({ returnTo });
  if (referralCode) params.set("ref", referralCode);
  const anon = typeof window === "undefined" ? null : anonId();
  if (anon) params.set("anon", anon);

  return (
    <>
      <Button asChild type="button" variant="outline" className="w-full h-11 gap-2 bg-white text-[#1f1f1f] hover:bg-white/90" data-testid={`button-google-${where}`}>
        <a href={`/api/auth/google?${params.toString()}`} onClick={() => trackEvent("google_signin_started", { where })}>
          <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          Continue with Google
        </a>
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}

/** Plain-language reasons for ?google=… on the sign-in page. */
export const GOOGLE_SIGNIN_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  expired: "That Google sign-in took too long. Please try again.",
  failed: "We couldn't complete Google sign-in. Please try again, or use your email and password.",
  unverified: "Your Google account's email isn't verified, so we can't use it to sign in.",
  disabled: "This account has been disabled.",
  two_step: "This account uses two-step sign-in. Sign in with your email, password and authenticator code.",
  limit: "We've reached the limit of new accounts from your network. Please contact support.",
  busy: "Too many sign-in attempts. Please wait 15 minutes and try again.",
  off: "Google sign-in isn't available right now. Use your email and password.",
};
