import { describe, expect, it, vi } from "vitest";
import { allowedBeforeConfirmation, emailConfirmGate } from "./emailConfirmGate.js";

describe("unconfirmed-email gate", () => {
  it("lets a new account make a video card, pay and manage its account", () => {
    for (const [method, path, body] of [
      ["GET", "/jobs/abc", undefined],
      ["POST", "/holiday/preset-voice", {}],
      ["POST", "/holiday/music/classic", {}],
      ["POST", "/storage/uploads/request-url", {}],
      ["POST", "/narrations", {}],
      ["POST", "/studio/render", { holidayCard: { theme: "classic" } }],
      ["POST", "/billing/checkout", {}],
      ["POST", "/gifts/checkout", {}],
      ["POST", "/auth/email-confirmation/session", {}],
      ["PATCH", "/auth/profile", {}],
      ["POST", "/support", {}],
      ["DELETE", "/videos/v1", undefined],
      ["POST", "/jobs/j1/cancel", {}],
    ] as const) expect(allowedBeforeConfirmation(method, path, body), `${method} ${path}`).toBe(true);
  });

  it("holds back AI generations, publishing and other renders until confirmed", () => {
    for (const [method, path, body] of [
      ["POST", "/jobs", {}],
      ["POST", "/image-packs", {}],
      ["POST", "/prompt/video", {}],
      ["POST", "/music/request-vocals", {}],
      ["POST", "/studio/render", { name: "not a card" }],
      ["POST", "/studio/render", { holidayCard: true }],
      ["PATCH", "/videos/v1/visibility", {}],
      ["POST", "/videos/v1/lipsync", {}],
      ["POST", "/audio/import-from-link", {}],
    ] as const) expect(allowedBeforeConfirmation(method, path, body), `${method} ${path}`).toBe(false);
  });

  it("only applies to signed-in accounts that have not confirmed", () => {
    const run = (user: unknown) => {
      const next = vi.fn();
      const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
      emailConfirmGate({ user, method: "POST", path: "/jobs", body: {} } as never, res as never, next);
      return { next, res };
    };
    expect(run(undefined).next).toHaveBeenCalled();
    expect(run({ id: "u", emailConfirmed: true }).next).toHaveBeenCalled();
    const blocked = run({ id: "u", emailConfirmed: false });
    expect(blocked.next).not.toHaveBeenCalled();
    expect(blocked.res.status).toHaveBeenCalledWith(403);
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "EMAIL_CONFIRMATION_REQUIRED" }));
  });
});
