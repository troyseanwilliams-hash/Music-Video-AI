import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MailCheck, X } from "lucide-react";
import { AUTH_QUERY_KEY, useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackEvent } from "@/lib/analytics";
import { metaCompleteRegistration } from "@/lib/metaPixel";

async function post(action: "confirm" | "resend", code?: string): Promise<{ verified?: boolean; emailSent?: boolean }> {
  const res = await fetch("/api/auth/email-confirmation/session", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...(code ? { code } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Something went wrong. Please try again.");
  return data;
}

/**
 * Lets a signed-in account confirm its email with the 8-digit code (or the
 * emailed link, which fills it in). Shows nothing once the email is confirmed.
 */
export function ConfirmEmailPanel({ reason, initialCode = "", autoSubmit = false, compact = false, onConfirmed }: {
  reason?: string; initialCode?: string; autoSubmit?: boolean; compact?: boolean; onConfirmed?: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [code, setCode] = useState(initialCode.replace(/\D/g, "").slice(0, 8));
  const [busy, setBusy] = useState<"confirm" | "resend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const tried = useRef(false);

  async function confirm(value = code) {
    if (busy || value.length !== 8) return;
    setBusy("confirm");
    setError(null);
    try {
      const r = await post("confirm", value);
      if (r.verified) {
        setDone(true);
        trackEvent("email_confirmed", {});
        await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
        onConfirmed?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
    } finally {
      setBusy(null);
    }
  }

  async function resend() {
    if (busy) return;
    setBusy("resend");
    setError(null);
    setNote(null);
    try {
      const r = await post("resend");
      if (r.verified) {
        setDone(true);
        await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
        return;
      }
      setNote(r.emailSent === false ? "We couldn't send the email. Try again in a minute, or contact support." : `New code sent to ${user?.email ?? "your email"}. Check your spam folder too.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send a new code.");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (autoSubmit && !tried.current && code.length === 8 && user && user.emailConfirmed === false) {
      tried.current = true;
      void confirm(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSubmit, user?.emailConfirmed]);

  if (!user) return null;
  if (done || user.emailConfirmed !== false) {
    return done ? (
      <p className="flex items-center gap-2 text-sm text-green-400" data-testid="text-email-confirmed">
        <CheckCircle2 className="h-4 w-4" /> Email confirmed. Everything is unlocked.
      </p>
    ) : null;
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-4"} data-testid="panel-confirm-email">
      <p className="flex items-start gap-2 text-sm">
        <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          {reason ?? "Confirm your email to download, share and use every tool."}{" "}
          We sent a link and an 8-digit code to <span className="font-semibold">{user.email}</span>.
        </span>
      </p>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="8-digit code"
          aria-label="Confirmation code"
          className="h-9 w-36 tracking-widest"
          data-testid="input-confirm-code"
        />
        <Button type="submit" size="sm" disabled={code.length !== 8 || !!busy} data-testid="button-confirm-email">
          {busy === "confirm" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null} Confirm
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => void resend()} disabled={!!busy} data-testid="button-resend-code">
          {busy === "resend" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null} Send a new code
        </Button>
      </form>
      {error && <p className="text-xs text-destructive" data-testid="text-confirm-error">{error}</p>}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

const DISMISS_KEY = "abs-confirm-banner-dismissed";

/**
 * A slim reminder across the top for signed-in accounts that haven't
 * confirmed their email. Also records a Google sign-up arriving with
 * ?signup=google, then tidies the address bar.
 */
export function ConfirmEmailBanner() {
  const { user } = useAuth();
  const [location] = useLocation();
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("signup") !== "google") return;
    metaCompleteRegistration();
    trackEvent("signup_completed_google", {});
    url.searchParams.delete("signup");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [location]);

  if (!user || user.emailConfirmed !== false || dismissed) return null;
  const here = location.replace(/\/$/, "");
  if (here === "/confirm-email") return null;
  return (
    <div className="border-b border-primary/30 bg-primary/10 px-4 py-2 text-sm" data-testid="banner-confirm-email">
      <div className="container mx-auto flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <MailCheck className="h-4 w-4 shrink-0 text-primary" />
          Confirm your email to download, share and unlock every tool.
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <Link href={`/confirm-email?returnTo=${encodeURIComponent(location)}`} className="font-semibold text-primary underline" data-testid="link-confirm-email">
            Enter code
          </Link>
          <button type="button" aria-label="Hide for now" className="rounded p-1 text-muted-foreground hover:text-foreground"
            onClick={() => { setDismissed(true); try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* private mode */ } }}>
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
    </div>
  );
}
