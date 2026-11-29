import { logger } from "./logger.js";

// Replit Autoscale only gives an instance CPU while it is serving a request,
// and may shut an idle instance down. Renders run in the background after the
// customer's request has returned, so they stall. While a job is running we
// keep one request open against our own public URL; with Autoscale capped at
// one instance it lands on this same instance and keeps the CPU allocated.

export const KEEPALIVE_PATH = "/api/internal/keepalive";
export const KEEPALIVE_HOLD_MS = 45_000;
const GRACE_MS = 20_000;
const RETRY_DELAY_MS = 5_000;

let active = false;
let looping = false;
let graceTimer: ReturnType<typeof setTimeout> | null = null;
const waiters = new Set<() => void>();

export function keepAwakeUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.REPLIT_DEPLOYMENT !== "1") return null;
  if ((env.KEEP_AWAKE ?? "").toLowerCase() === "off") return null;
  const domain = (env.REPLIT_DOMAINS ?? "").split(",")[0]?.trim();
  if (domain) return `https://${domain}${KEEPALIVE_PATH}`;
  const appUrl = (env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https:\/\//.test(appUrl)) return `${appUrl}${KEEPALIVE_PATH}`;
  return null;
}

export function isKeepAwakeActive(): boolean {
  return active;
}

/** Call with true when a job starts and false when it ends. */
export function setKeepAwakeActive(on: boolean): void {
  if (on) {
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
    active = true;
    void runLoop();
    return;
  }
  // Stay awake briefly so the next queued job can be claimed.
  if (graceTimer || !active) return;
  graceTimer = setTimeout(() => {
    graceTimer = null;
    active = false;
    for (const release of waiters) release();
    waiters.clear();
  }, GRACE_MS);
  graceTimer.unref?.();
}

/** Route handler side: hold the request while work is running. */
export function holdWhileActive(holdMs = KEEPALIVE_HOLD_MS): Promise<void> {
  if (!active) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiters.delete(done);
      resolve();
    };
    const timer = setTimeout(done, holdMs);
    waiters.add(done);
  });
}

async function runLoop(): Promise<void> {
  if (looping) return;
  const url = keepAwakeUrl();
  if (!url) return;
  looping = true;
  logger.info("Keep-awake started");
  try {
    while (active) {
      try {
        const res = await fetch(`${url}?t=${Date.now()}`, {
          headers: { "cache-control": "no-store" },
          signal: AbortSignal.timeout(KEEPALIVE_HOLD_MS + 15_000),
        });
        await res.arrayBuffer().catch(() => undefined);
        if (!res.ok) {
          logger.warn({ status: res.status }, "Keep-awake request failed");
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        }
      } catch (err) {
        logger.warn({ err }, "Keep-awake request error");
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      }
    }
  } finally {
    looping = false;
    logger.info("Keep-awake stopped");
  }
}
