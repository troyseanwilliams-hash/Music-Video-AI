import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cardsMade: 0,
  balance: 150,
  manifest: null as Record<string, unknown> | null,
  lockCredits: vi.fn(),
}));

vi.mock("@workspace/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@workspace/db")>();
  const query = (rows: unknown[]) => {
    const chain = {
      where: () => chain,
      limit: async () => rows,
      then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
    };
    return chain;
  };
  const db = {
    select: () => ({
      from: (table: unknown) => query(table === original.usersTable ? [{
        id: "card-user", email: "card-user@example.test", subscriptionStatus: "trial",
        trialEndsAt: new Date("2099-01-01"), copyrightAcceptedAt: new Date(),
      }] : table === original.jobsTable ? [{ used: 0 }] : []),
    }),
    execute: vi.fn(),
    insert: () => ({
      values: (values: { manifest: Record<string, unknown> }) => {
        state.manifest = values.manifest;
        return { returning: async () => [{ id: "test-render", ...values }] };
      },
    }),
    transaction: async (run: (tx: unknown) => unknown) => run(db),
  };
  return {
    ...original, db,
    lockActiveCredits: (...args: unknown[]) => {
      state.lockCredits(...args);
      return Promise.resolve({ creditsRemaining: state.balance });
    },
  };
});
vi.mock("../lib/paidCreditEntitlement.js", () => ({
  canUseBrandKit: vi.fn(async () => false),
  canUseSubtitles: vi.fn(() => false),
  hasPurchasedTopupCredits: vi.fn(async () => false),
}));
vi.mock("./holiday.js", () => ({ holidayCardsMade: () => Promise.resolve(state.cardsMade) }));
vi.mock("../lib/objectStorage.js", () => ({
  ObjectNotFoundError: class extends Error {},
  ObjectStorageService: class {
    getObjectEntityFile() { return Promise.resolve({}); }
  },
}));

import router from "./studio.js";

async function createCard(voicePath: string) {
  const handler = router.stack.find((layer) => layer.route?.path === "/studio/render")!.route!.stack[0].handle;
  const req = {
    isAuthenticated: () => true,
    user: { id: "card-user" }, ip: "127.0.0.1",
    log: { info: vi.fn() },
    body: {
      acceptCopyright: true,
      holidayCard: { theme: "classic" },
      segments: [{ kind: "photo", objectPath: "/objects/uploads/card-user/photo.jpg", durationSec: 12 }],
      audioClips: [{
        id: "voice", name: "Greeting", objectPath: voicePath,
        startSec: 1, durationSec: 5, trimStart: 0, volume: 1, role: "voice",
      }],
    },
  };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await handler(req as never, res as never, vi.fn());
  return res;
}

describe("holiday-card render credit pricing", () => {
  beforeEach(() => {
    state.cardsMade = 0;
    state.balance = 150;
    state.manifest = null;
    state.lockCredits.mockClear();
  });

  it("queues the first card with a default ready-made recording for zero credits, even at zero balance", async () => {
    state.balance = 0;
    const res = await createCard("/objects/holiday-voices/classic/2-female.mp3");
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0]).toMatchObject({ estimatedCost: 0, charged: false });
    expect(state.manifest).toMatchObject({ chargeAmount: 0, chargeCredits: false });
    expect(state.lockCredits).not.toHaveBeenCalled();
  });

  it.each([
    ["/objects/holiday-voices/classic/2-male.mp3", 5],
    ["/objects/uploads/card-user/own-voice.webm", 5],
  ])("retains the five-credit surcharge for %s", async (path, cost) => {
    const res = await createCard(path);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0]).toMatchObject({ estimatedCost: cost, charged: true });
    expect(state.manifest).toMatchObject({ chargeAmount: cost, chargeCredits: true });
  });

  it("preserves the ten-credit later-card fee while the default recording remains free", async () => {
    state.cardsMade = 1;
    const res = await createCard("/objects/holiday-voices/classic/2-female.mp3");
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0]).toMatchObject({ estimatedCost: 10, charged: true });
    expect(state.manifest).toMatchObject({ chargeAmount: 10, chargeCredits: true });
  });

  it("rejects a paid alternative at zero balance rather than silently making it free", async () => {
    state.balance = 0;
    const res = await createCard("/objects/holiday-voices/classic/2-male.mp3");
    expect(res.status).toHaveBeenCalledWith(402);
    expect(res.json.mock.calls[0][0]).toMatchObject({ creditsRequired: 5, code: "INSUFFICIENT_CREDITS" });
    expect(state.manifest).toBeNull();
  });
});
