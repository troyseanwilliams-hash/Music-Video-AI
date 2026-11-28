// Provider balance monitoring: checks the AI providers that expose a balance
// (Runway credits, ElevenLabs characters, Kling direct resource packs) and
// emails ADMIN_EMAIL when one runs low. Pixazo (which fronts Kling) has no
// balance endpoint, so its billing errors are reported as they happen instead
// (see notePixazoBillingError). Runs inside the published API process.
import { createHmac } from "node:crypto";
import { logger } from "./logger.js";

export interface ProviderBalance {
  provider: string;
  ok: boolean;
  remaining?: number;
  unit?: string;
  /** Alert when remaining is at or below this. */
  threshold?: number;
  low?: boolean;
  detail?: string;
  /** Where to top up or check by hand. */
  dashboard: string;
}

const envNum = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

export const thresholds = () => ({
  runway: envNum("RUNWAY_LOW_CREDITS", 1000), // Runway credits ($0.01 each): $10
  elevenlabs: envNum("ELEVENLABS_LOW_CHARACTERS", 50_000),
  kling: envNum("KLING_LOW_UNITS", 100),
});

async function getJson(url: string, headers: Record<string, string>): Promise<{ status: number; body: unknown }> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  const text = await r.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  return { status: r.status, body };
}

export function withLowFlag(b: ProviderBalance): ProviderBalance {
  if (b.ok && typeof b.remaining === "number" && typeof b.threshold === "number") {
    return { ...b, low: b.remaining <= b.threshold };
  }
  return b;
}

export async function checkRunway(): Promise<ProviderBalance | null> {
  const key = process.env.RUNWAY_API_KEY?.trim();
  if (!key) return null;
  const base: ProviderBalance = { provider: "Runway", ok: false, unit: "credits", threshold: thresholds().runway, dashboard: "https://dev.runwayml.com/" };
  try {
    const { status, body } = await getJson("https://api.dev.runwayml.com/v1/organization", { Authorization: `Bearer ${key}`, "X-Runway-Version": "2024-11-06" });
    const credits = (body as { creditBalance?: unknown })?.creditBalance;
    if (status !== 200 || typeof credits !== "number") return { ...base, detail: `Balance check failed (HTTP ${status})` };
    return withLowFlag({ ...base, ok: true, remaining: credits, detail: `about $${(credits / 100).toFixed(2)}` });
  } catch (err) {
    return { ...base, detail: `Balance check failed: ${String(err).slice(0, 120)}` };
  }
}

export async function checkElevenLabs(): Promise<ProviderBalance | null> {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) return null;
  const base: ProviderBalance = { provider: "ElevenLabs", ok: false, unit: "characters", threshold: thresholds().elevenlabs, dashboard: "https://elevenlabs.io/app/subscription" };
  try {
    const { status, body } = await getJson("https://api.elevenlabs.io/v1/user/subscription", { "xi-api-key": key });
    const b = body as { character_count?: unknown; character_limit?: unknown; next_character_count_reset_unix?: unknown; tier?: unknown };
    if (status !== 200 || typeof b.character_count !== "number" || typeof b.character_limit !== "number") {
      return { ...base, detail: `Balance check failed (HTTP ${status})` };
    }
    const reset = typeof b.next_character_count_reset_unix === "number"
      ? `, resets ${new Date(b.next_character_count_reset_unix * 1000).toISOString().slice(0, 10)}` : "";
    return withLowFlag({ ...base, ok: true, remaining: b.character_limit - b.character_count, detail: `${String(b.tier ?? "")} plan, ${b.character_count.toLocaleString()} of ${b.character_limit.toLocaleString()} used${reset}` });
  } catch (err) {
    return { ...base, detail: `Balance check failed: ${String(err).slice(0, 120)}` };
  }
}

export async function checkKlingDirect(): Promise<ProviderBalance | null> {
  const ak = process.env.KLING_DIRECT_ACCESS_KEY?.trim();
  const sk = process.env.KLING_DIRECT_SECRET_KEY?.trim();
  if (!ak || !sk) return null;
  const base: ProviderBalance = { provider: "Kling (direct)", ok: false, unit: "units", threshold: thresholds().kling, dashboard: "https://app.klingai.com/global/dev/" };
  try {
    const now = Math.floor(Date.now() / 1000);
    const enc = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const h = enc({ alg: "HS256", typ: "JWT" });
    const p = enc({ iss: ak, exp: now + 1800, nbf: now - 5 });
    const token = `${h}.${p}.${createHmac("sha256", sk).update(`${h}.${p}`).digest("base64url")}`;
    const apiBase = (process.env.KLING_DIRECT_API_BASE?.trim() || "https://api-singapore.klingai.com").replace(/\/+$/, "");
    const { status, body } = await getJson(`${apiBase}/account/costs?start_time=${(now - 365 * 86400) * 1000}&end_time=${now * 1000}`, { Authorization: `Bearer ${token}` });
    const packs = (body as { data?: { resource_pack_subscribe_infos?: { remaining_quantity?: number; status?: string }[] } })?.data?.resource_pack_subscribe_infos;
    if (status !== 200 || !Array.isArray(packs)) return { ...base, detail: `Balance check failed (HTTP ${status})` };
    const remaining = packs.filter((x) => x.status === "online").reduce((sum, x) => sum + (Number(x.remaining_quantity) || 0), 0);
    return withLowFlag({ ...base, ok: true, remaining, detail: `${packs.length} resource pack(s)` });
  } catch (err) {
    return { ...base, detail: `Balance check failed: ${String(err).slice(0, 120)}` };
  }
}

export function pixazoStatus(): ProviderBalance | null {
  if (!process.env.PIXAZO_API_KEY?.trim()) return null;
  return {
    provider: "Pixazo (Kling)",
    ok: true,
    detail: lastPixazoBillingError
      ? `Last billing error ${new Date(lastPixazoBillingError.at).toISOString()}: ${lastPixazoBillingError.message}`
      : "No balance check available; you'll be emailed if Pixazo rejects a request for billing reasons.",
    low: !!lastPixazoBillingError && Date.now() - lastPixazoBillingError.at < 24 * 3600_000,
    dashboard: "https://www.pixazo.ai/",
  };
}

export async function checkAllProviderBalances(): Promise<ProviderBalance[]> {
  const results = await Promise.all([checkRunway(), checkElevenLabs(), checkKlingDirect()]);
  return [...results, pixazoStatus()].filter((x): x is ProviderBalance => !!x);
}

// --- Alerts ---------------------------------------------------------------

const lastAlertAt = new Map<string, number>();
const ALERT_EVERY_MS = 24 * 3600_000;
let lastPixazoBillingError: { at: number; message: string } | null = null;

/** Providers that need an email now (low or failing), at most once a day each. */
export function dueAlerts(balances: ProviderBalance[], now = Date.now()): ProviderBalance[] {
  return balances.filter((b) => {
    if (!(b.low || !b.ok)) return false;
    const last = lastAlertAt.get(b.provider) ?? 0;
    return now - last >= ALERT_EVERY_MS;
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function balanceEmailHtml(alerts: ProviderBalance[], all: ProviderBalance[]): string {
  const row = (b: ProviderBalance) => `<tr>
<td style="padding:6px 10px;border-bottom:1px solid #eee"><strong>${esc(b.provider)}</strong></td>
<td style="padding:6px 10px;border-bottom:1px solid #eee">${typeof b.remaining === "number" ? `${b.remaining.toLocaleString()} ${esc(b.unit ?? "")}` : "n/a"}</td>
<td style="padding:6px 10px;border-bottom:1px solid #eee;color:${b.low || !b.ok ? "#b42318" : "#067647"}">${b.low ? "LOW" : b.ok ? "OK" : "CHECK FAILED"}</td>
<td style="padding:6px 10px;border-bottom:1px solid #eee;font-size:12px;color:#555">${esc(b.detail ?? "")} <a href="${b.dashboard}">Open</a></td></tr>`;
  return `<div style="font-family:sans-serif;padding:16px">
<h2 style="margin:0 0 8px">AIBeatSync provider alert</h2>
<p style="margin:0 0 12px">${alerts.map((a) => esc(a.provider)).join(", ")} ${alerts.length === 1 ? "needs" : "need"} attention. Top up before customers' videos start failing.</p>
<table style="border-collapse:collapse;font-size:14px">${all.map(row).join("")}</table>
<p style="font-size:12px;color:#777;margin-top:12px">Thresholds: Runway ${thresholds().runway} credits, ElevenLabs ${thresholds().elevenlabs.toLocaleString()} characters, Kling ${thresholds().kling} units. Change them with the RUNWAY_LOW_CREDITS, ELEVENLABS_LOW_CHARACTERS and KLING_LOW_UNITS secrets.</p></div>`;
}

async function sendAdminEmail(subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.ADMIN_EMAIL;
  if (!key || !to) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "AIBeatSync Monitor <notifications@aibeatsync.com>", to, subject, html }),
      signal: AbortSignal.timeout(15_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function runBalanceCheck(): Promise<ProviderBalance[]> {
  const all = await checkAllProviderBalances();
  const alerts = dueAlerts(all);
  if (alerts.length) {
    const sent = await sendAdminEmail(`Low balance: ${alerts.map((a) => a.provider).join(", ")}`, balanceEmailHtml(alerts, all));
    if (sent) for (const a of alerts) lastAlertAt.set(a.provider, Date.now());
    logger.warn({ alerts: alerts.map((a) => ({ provider: a.provider, remaining: a.remaining, detail: a.detail })), sent }, "Provider balance alert");
  } else {
    logger.info({ balances: all.map((b) => ({ provider: b.provider, remaining: b.remaining, low: b.low })) }, "Provider balances OK");
  }
  return all;
}

/**
 * Pixazo has no balance API: call this with any failed submission so billing
 * failures (out of credit, payment required, quota) alert the admin right away.
 */
export function notePixazoBillingError(status: number, text: string): void {
  if (!(status === 402 || /insufficient|balance|credit|quota|payment|billing|recharge|top.?up/i.test(text))) return;
  lastPixazoBillingError = { at: Date.now(), message: `HTTP ${status}: ${text.slice(0, 200)}` };
  const status_ = pixazoStatus();
  if (!status_ || !dueAlerts([status_]).length) return;
  lastAlertAt.set(status_.provider, Date.now());
  void sendAdminEmail("Pixazo (Kling) rejected a video request: check your balance", balanceEmailHtml([status_], [status_]));
}

let timer: NodeJS.Timeout | null = null;
/** Checks 2 minutes after start, then every 6 hours. Production only. */
export function startProviderBalanceMonitor(): void {
  if (timer || process.env.PROVIDER_MONITOR_DISABLED === "true") return;
  const run = () => { runBalanceCheck().catch((err) => logger.error({ err }, "Provider balance check failed")); };
  setTimeout(run, 2 * 60_000).unref();
  timer = setInterval(run, 6 * 3600_000);
  timer.unref();
}
