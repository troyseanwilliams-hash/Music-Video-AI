import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSignup, looksGeneratedName } from "./signupGuard.js";

describe("looksGeneratedName", () => {
  it("flags the random names bots used", () => {
    for (const n of ["Ot8ltIreV0", "vyhsUspPRPjnxUsJNtjZkeRH", "EhHQlQHSevPAncecBQaEF", "aFpfk6baqb", "XVnfCUMp0M", "CURiMsGRGNeWcArImRtNfmL"]) {
      expect(looksGeneratedName(n), n).toBe(true);
    }
  });
  it("lets real names through", () => {
    for (const n of ["Troy Williams", "Jane", "McDonald", "McKenzieSmith", "DeShawn", "TROYWILLIAMS", "troy2024", "Jean-Luc Picard", "O'Brien", "Signup Test"]) {
      expect(looksGeneratedName(n), n).toBe(false);
    }
  });
});

describe("checkSignup", () => {
  afterEach(() => vi.unstubAllEnvs());
  const ok = { name: "Jane Smith", elapsedMs: 8000 };

  it("allows a normal person", async () => {
    expect(await checkSignup(ok)).toEqual({ ok: true });
  });
  it("blocks the hidden field, fast forms and missing timers", async () => {
    expect(await checkSignup({ ...ok, website: "http://spam" })).toMatchObject({ ok: false, reason: "honeypot" });
    expect(await checkSignup({ ...ok, elapsedMs: 400 })).toMatchObject({ ok: false, reason: "too_fast" });
    expect(await checkSignup({ name: "Jane Smith" })).toMatchObject({ ok: false, reason: "no_timer" });
  });
  it("blocks machine-made names", async () => {
    expect(await checkSignup({ ...ok, name: "Ot8ltIreV0" })).toMatchObject({ ok: false, reason: "name" });
  });
  it("needs a Turnstile token only once both keys are set", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    expect(await checkSignup(ok)).toEqual({ ok: true });
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    expect(await checkSignup(ok)).toMatchObject({ ok: false, reason: "turnstile" });
  });
});
