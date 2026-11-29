// The Claude model the app uses for prompts, scene scripts and lyrics.
// Env overrides (PROMPT_ANTHROPIC_MODEL / LYRICS_ANTHROPIC_MODEL) still win.
import { logger } from "./logger.js";

export const CLAUDE_MODEL = "claude-sonnet-5-5";
/** Used if the provider doesn't offer CLAUDE_MODEL yet (e.g. a proxy lagging behind). */
export const CLAUDE_FALLBACK_MODEL = "claude-sonnet-4-5";

/** Claude 5 models reject the temperature setting; older ones accept it. */
export function supportsTemperature(model: string): boolean {
  return !/^claude-[a-z]+-5/.test(model);
}

/** `{ temperature }` for models that take it, otherwise nothing. */
export function temperatureParam(model: string, temperature: number): { temperature?: number } {
  return supportsTemperature(model) ? { temperature } : {};
}

/** True when an Anthropic error means "this model (or a setting for it) isn't available". */
export function isModelUnavailable(err: unknown): boolean {
  const e = err as { status?: number; message?: string } | null;
  const status = e?.status ?? Number(/^Anthropic (\d{3})/.exec(e?.message ?? "")?.[1] ?? 0);
  if (status === 404) return true;
  return status === 400 && /model|temperature/i.test(e?.message ?? "");
}

/** Runs with the model, retrying once on the fallback model if that model isn't available. */
export async function withModelFallback<T>(model: string, run: (model: string) => Promise<T>): Promise<T> {
  try {
    return await run(model);
  } catch (err) {
    if (model === CLAUDE_FALLBACK_MODEL || !isModelUnavailable(err)) throw err;
    logger.warn({ err, model, fallback: CLAUDE_FALLBACK_MODEL }, "Claude model unavailable; using fallback");
    return run(CLAUDE_FALLBACK_MODEL);
  }
}
