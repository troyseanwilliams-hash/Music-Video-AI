import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Check, Copy, Tag, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { trackEvent } from "@/lib/analytics";
import { CYBER_MONDAY, cyberMondayLive } from "@/lib/cyberMonday";

const DISMISS_KEY = "cm2026-banner-dismissed";

/** Site-wide strip under the navbar while the Cyber Monday code is live. */
export function CyberMondayBanner() {
  const { user } = useAuth();
  const [location] = useLocation();
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
  });
  const [copied, setCopied] = useState(false);

  // Re-check every minute so it appears and disappears on time for open tabs.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  if (dismissed || location.startsWith("/admin") || !cyberMondayLive(now, user?.subscriptionStatus)) return null;

  function copy() {
    void navigator.clipboard?.writeText(CYBER_MONDAY.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
    trackEvent("cyber_monday_code_copied", { where: "banner" });
  }

  return (
    <div className="relative border-b border-primary/30 bg-gradient-to-r from-[#3b1a6b] via-[#5b2a86] to-[#3b1a6b] px-10 py-2 text-center text-sm text-white" data-testid="banner-cyber-monday">
      <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <Tag className="h-4 w-4 shrink-0 text-[#ffd23f]" />
        <strong>{CYBER_MONDAY.headline}.</strong>
        <span>Use code</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded border border-dashed border-[#ffd23f] px-2 py-0.5 font-mono font-bold tracking-wider text-[#ffd23f]" data-testid="button-cyber-monday-copy">
          {CYBER_MONDAY.code} {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
        <span className="opacity-80">Ends Wed, Dec 2.</span>
        <Link href="/pricing" onClick={() => trackEvent("cyber_monday_banner_clicked", { where: location })} className="font-semibold underline" data-testid="link-cyber-monday-pricing">See plans</Link>
      </span>
      <button type="button" aria-label="Hide this offer" onClick={() => { setDismissed(true); try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ } }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
