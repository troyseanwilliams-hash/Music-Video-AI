import { describe, expect, it } from "vitest";
import { BrandKitSchema } from "./brand-kit.js";
import { VideoOverlaySchema } from "../lib/editorLayersSchema.js";
import { canUseBrandKit } from "../lib/paidCreditEntitlement.js";

// Minimal stand-in for drizzle: each select() resolves to the next queued row list.
function fakeExec(results: unknown[][]) {
  const queue = [...results];
  const chain = { from: () => chain, where: () => chain, limit: async () => queue.shift() ?? [] };
  return { select: () => chain } as never;
}

describe("brand kit + cards", () => {
  it("accepts a full brand kit and partial saves", () => {
    expect(BrandKitSchema.safeParse({ watermark: { kind: "text", text: "StrangeOrTrue", position: "bottom-right", opacity: 0.8, size: 0.04 }, colors: { bg: "#0f2b26", accent: "#d9823b", text: "#ffffff" }, voiceId: "abc" }).success).toBe(true);
    expect(BrandKitSchema.safeParse({ colors: { bg: "#000000", accent: "#ffffff", text: "#ffffff" } }).success).toBe(true);
    expect(BrandKitSchema.safeParse({ colors: { bg: "red", accent: "#ffffff", text: "#ffffff" } }).success).toBe(false);
    expect(BrandKitSchema.safeParse({ hack: true }).success).toBe(false);
  });
  it("lets a card image overlay keep its card text", () => {
    const base = { id: "c1", kind: "image", name: "Title card: Hi", objectPath: "/objects/uploads/u/c.png", startSec: 0, durationSec: 4, trimStart: 0, x: 0, y: 0, width: 1, height: 1, layout: "custom", volume: 0, cornerRadius: 0, borderWidth: 0, borderColor: "#ffffff" };
    expect(VideoOverlaySchema.safeParse({ ...base, card: { template: "title", fields: { title: "Hi" }, bg: "#0f2b26", accent: "#d9823b", text: "#ffffff" } }).success).toBe(true);
    expect(VideoOverlaySchema.safeParse({ ...base, card: { template: "poster", fields: {}, bg: "#0f2b26", accent: "#d9823b", text: "#ffffff" } }).success).toBe(false);
  });
  it("gives the brand kit to plans and pack buyers, not the free trial", async () => {
    process.env.ADMIN_EMAIL = "boss@example.com";
    expect(await canUseBrandKit(fakeExec([]), { id: "u", subscriptionStatus: "active" })).toBe(true);
    expect(await canUseBrandKit(fakeExec([]), { id: "u", email: "Boss@example.com", subscriptionStatus: "none" })).toBe(true);
    expect(await canUseBrandKit(fakeExec([[{ topupCredits: 50 }], [{ id: 1 }]]), { id: "u", subscriptionStatus: "trial" })).toBe(true);
    expect(await canUseBrandKit(fakeExec([[]]), { id: "u", subscriptionStatus: "trial" })).toBe(false);
    expect(await canUseBrandKit(fakeExec([[{ topupCredits: 50 }], []]), { id: "u", subscriptionStatus: "none" })).toBe(false);
    expect(await canUseBrandKit(fakeExec([]), null)).toBe(false);
  });
});
