// AIPodSync and AISync Suite were retired (Nov 2026); their domains point at
// this app and send visitors to the matching AIBeatSync page.
const RETIRED_HOSTS: Record<string, string> = {
  "aipodsync.com": "/editor",
  "www.aipodsync.com": "/editor",
  "aisyncsuite.com": "/pricing",
  "www.aisyncsuite.com": "/pricing",
};

export const MAIN_SITE = "https://aibeatsync.com";

/** Where a request to a retired domain goes, or null for every other host. */
export function retiredDomainRedirect(host: string | undefined, path: string): string | null {
  const h = (host ?? "").toLowerCase().split(":")[0]!;
  const landing = RETIRED_HOSTS[h];
  if (!landing) return null;
  const source = h.replace(/^www\./, "").replace(/\.com$/, "");
  // Keep API calls and deep links working where the path exists on AIBeatSync.
  const target = path === "/" || path === "" ? landing : path;
  const sep = target.includes("?") ? "&" : "?";
  return `${MAIN_SITE}${target}${sep}utm_source=${source}&utm_medium=redirect`;
}
