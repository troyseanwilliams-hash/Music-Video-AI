// Meta (Facebook) Pixel helper for AIBeatSync.
// The base code in index.html loads the pixel and fires the first PageView.
// Every call is a no-op if the pixel failed to load, and nothing here may throw.
// Never pass personal data (names, emails, prompts, lyrics, file names).

const PURCHASE_STASH_KEY = "bv-meta-pending-purchase";
type FbqParams = Record<string, string | number | boolean>;

declare global {
  interface Window { fbq?: (...args: unknown[]) => void; }
}

function fbq(...args: unknown[]): void {
  try {
    if (typeof window !== "undefined" && typeof window.fbq === "function") window.fbq(...args);
  } catch { /* never affect the product */ }
}

let lastPath: string | null = null;

/** Call on every route change. First call is skipped (index.html already sent PageView). */
export function metaPageView(path: string): void {
  if (lastPath === null) { lastPath = path; return; }
  if (path === lastPath) return;
  lastPath = path;
  fbq("track", "PageView");
}

export function metaCompleteRegistration(): void { fbq("track", "CompleteRegistration"); }

export function metaStartCreation(contentType: string): void {
  fbq("trackCustom", "StartCreation", { content_type: contentType });
}

/** value = price in dollars (e.g. 9.99), or undefined if unknown. */
export function metaInitiateCheckout(plan: string, value?: number): void {
  const params: FbqParams = { content_name: plan, currency: "USD" };
  if (typeof value === "number" && Number.isFinite(value)) params.value = value;
  fbq("track", "InitiateCheckout", params);
  try { sessionStorage.setItem(PURCHASE_STASH_KEY, JSON.stringify(params)); } catch { /* private mode */ }
}

/** Call once when checkout returns with status=success. */
export function metaPurchase(): void {
  let params: FbqParams = { currency: "USD", value: 0 };
  try {
    const raw = sessionStorage.getItem(PURCHASE_STASH_KEY);
    if (raw) { params = { ...params, ...(JSON.parse(raw) as FbqParams) }; sessionStorage.removeItem(PURCHASE_STASH_KEY); }
  } catch { /* use defaults */ }
  fbq("track", "Purchase", params);
}
