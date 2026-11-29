// Meta (Facebook/Instagram) Pixel for measuring ad campaigns.
//
// Sends page views plus a handful of funnel milestones so Ads Manager can show
// what the ads led to: signups, cards made, checkouts and purchases. Nothing
// personal is sent (no names, emails or message text), only event names and,
// for purchases, an amount.

export const META_PIXEL_ID = "1664308058500239";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[][]; loaded?: boolean; version?: string; push?: unknown };
declare global {
  interface Window { fbq?: Fbq; _fbq?: Fbq }
}

let started = false;

/** Our own analytics events that also go to Meta, and what Meta calls them. */
const META_EVENTS: Record<string, { name: string; custom?: boolean }> = {
  holiday_card_created: { name: "CardCreated", custom: true },
  plan_selected: { name: "InitiateCheckout" },
  gift_checkout_started: { name: "InitiateCheckout" },
};

function enabled(): boolean {
  if (typeof window === "undefined") return false;
  // Production site only, so local testing and previews don't pollute the data.
  return /(^|\.)aibeatsync\.com$/.test(window.location.hostname);
}

/** Loads the pixel once. The first page view is sent by metaPageview. */
export function startMetaPixel(): void {
  if (started || !enabled()) return;
  started = true;
  try {
    if (!window.fbq) {
      const fbq: Fbq = function (...args: unknown[]) {
        if (fbq.callMethod) fbq.callMethod(...args);
        else fbq.queue!.push(args);
      } as Fbq;
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = "2.0";
      fbq.queue = [];
      window.fbq = fbq;
      if (!window._fbq) window._fbq = fbq;
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(s);
    }
    window.fbq("init", META_PIXEL_ID);
  } catch {
    // Measurement must never affect the product.
  }
}

function send(...args: unknown[]): void {
  if (!started) return;
  try { window.fbq?.(...args); } catch { /* ignore */ }
}

/** Call on every route change (the site is a single-page app). */
export function metaPageview(): void {
  send("track", "PageView");
}

/** Forwards one of our analytics events to Meta when it is one that matters for ads. */
export function metaFromAnalytics(type: string): void {
  const e = META_EVENTS[type];
  if (!e) return;
  send(e.custom ? "trackCustom" : "track", e.name);
}

export function metaCompleteRegistration(): void {
  send("track", "CompleteRegistration");
}

/** A completed payment; amount in US dollars when known. */
export function metaPurchase(value?: number): void {
  send("track", "Purchase", { currency: "USD", value: typeof value === "number" && Number.isFinite(value) ? value : 0 });
}
