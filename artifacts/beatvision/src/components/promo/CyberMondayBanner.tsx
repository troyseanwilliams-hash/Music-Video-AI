import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Check, Copy, Tag, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { trackEvent } from "@/lib/analytics";
import { PLAN_PROMOTIONS } from "@/lib/cyberMonday";
import { usePlanPromotion } from "@/lib/usePlanPromotion";

/** Site-wide strip under the navbar for the current scheduled subscription offer. */
export function CyberMondayBanner() {
  const { user } = useAuth();
  const [location] = useLocation();
  const promotion = usePlanPromotion(user?.subscriptionStatus);
  const [dismissed, setDismissed] = useState(() => {
    const saved: Record<string, boolean> = {};
    for (const offer of PLAN_PROMOTIONS) {
      try { saved[offer.code] = sessionStorage.getItem(offer.dismissKey) === "1"; } catch { /* private mode */ }
    }
    return saved;
  });
  const [copied, setCopied] = useState(false);

  if (!promotion || dismissed[promotion.code] || location.startsWith("/admin")) return null;

  function copy() {
    if (!promotion) return;
    void navigator.clipboard?.writeText(promotion.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
    trackEvent(`${promotion.eventPrefix}_code_copied`, { where: "banner" });
  }

  return (
    <div className="relative border-b border-primary/30 bg-gradient-to-r from-[#3b1a6b] via-[#5b2a86] to-[#3b1a6b] px-10 py-2 text-center text-sm text-white" data-testid={`banner-${promotion.id}`}>
      <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <Tag className="h-4 w-4 shrink-0 text-[#ffd23f]" />
        <strong>{promotion.headline}.</strong>
        <span>Use code</span>
        <span className="inline-flex items-center">
          <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded border border-dashed border-[#ffd23f] px-2 py-0.5 font-mono font-bold tracking-wider text-[#ffd23f]" data-testid={`button-${promotion.id}-copy`}>
            {promotion.code} {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>.
        </span>
        <span className="opacity-80">{promotion.endLabel}</span>
        <Link href="/pricing" onClick={() => trackEvent(`${promotion.eventPrefix}_banner_clicked`, { where: location })} className="font-semibold underline" data-testid={`link-${promotion.id}-pricing`}>See plans</Link>
      </span>
      <button type="button" aria-label="Hide this offer" onClick={() => { setDismissed((saved) => ({ ...saved, [promotion.code]: true })); try { sessionStorage.setItem(promotion.dismissKey, "1"); } catch { /* ignore */ } }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
