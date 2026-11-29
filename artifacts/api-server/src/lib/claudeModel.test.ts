import { describe, expect, it, vi } from "vitest";
import { CLAUDE_FALLBACK_MODEL, CLAUDE_MODEL, isModelUnavailable, temperatureParam, withModelFallback } from "./claudeModel.js";

describe("Claude model", () => {
  it("defaults to Sonnet 5.5", () => {
    expect(CLAUDE_MODEL).toBe("claude-sonnet-5-5");
  });

  it("leaves temperature off for Claude 5 models", () => {
    expect(temperatureParam("claude-sonnet-5-5", 0.9)).toEqual({});
    expect(temperatureParam("claude-opus-5-5", 0.9)).toEqual({});
    expect(temperatureParam("claude-sonnet-4-5", 0.9)).toEqual({ temperature: 0.9 });
    expect(temperatureParam("claude-haiku-4-5-20251001", 0.2)).toEqual({ temperature: 0.2 });
  });

  it("falls back only when the model isn't available", async () => {
    const run = vi.fn(async (m: string) => {
      if (m === CLAUDE_MODEL) throw Object.assign(new Error("model not found"), { status: 404 });
      return m;
    });
    await expect(withModelFallback(CLAUDE_MODEL, run)).resolves.toBe(CLAUDE_FALLBACK_MODEL);
    await expect(withModelFallback(CLAUDE_MODEL, async () => { throw Object.assign(new Error("overloaded"), { status: 529 }); }))
      .rejects.toThrow("overloaded");
    expect(isModelUnavailable(new Error("Anthropic 404: not_found_error model"))).toBe(true);
    expect(isModelUnavailable(new Error("Anthropic 400: temperature is not supported"))).toBe(true);
    expect(isModelUnavailable(new Error("Anthropic 400: messages too long"))).toBe(false);
  });
});
