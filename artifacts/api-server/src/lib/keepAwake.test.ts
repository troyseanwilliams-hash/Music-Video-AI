import { describe, expect, it } from "vitest";
import { holdWhileActive, keepAwakeUrl } from "./keepAwake.js";

describe("keepAwakeUrl", () => {
  it("is off outside a deployment", () => {
    expect(keepAwakeUrl({ REPLIT_DOMAINS: "aibeatsync.com" })).toBeNull();
  });
  it("uses the first deployment domain", () => {
    expect(
      keepAwakeUrl({ REPLIT_DEPLOYMENT: "1", REPLIT_DOMAINS: "aibeatsync.com,x.replit.app" }),
    ).toBe("https://aibeatsync.com/api/internal/keepalive");
  });
  it("falls back to APP_URL", () => {
    expect(
      keepAwakeUrl({ REPLIT_DEPLOYMENT: "1", APP_URL: "https://aibeatsync.com/" }),
    ).toBe("https://aibeatsync.com/api/internal/keepalive");
  });
  it("can be switched off", () => {
    expect(
      keepAwakeUrl({ REPLIT_DEPLOYMENT: "1", REPLIT_DOMAINS: "aibeatsync.com", KEEP_AWAKE: "off" }),
    ).toBeNull();
  });
});

describe("holdWhileActive", () => {
  it("returns at once when no job is running", async () => {
    const t = Date.now();
    await holdWhileActive(5_000);
    expect(Date.now() - t).toBeLessThan(1_000);
  });
});
