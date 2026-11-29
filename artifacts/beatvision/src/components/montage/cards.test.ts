import { describe, expect, it } from "vitest";
import { cardName, cardReady, drawCard, frameSize, normalizeCard, wrapLines, type CardSpec } from "./cards";
import { normalizeOverlay } from "./overlayTypes";

function mockCtx() {
  const texts: string[] = [];
  let px = 10;
  const ctx = {
    set font(v: string) { px = Number(/(\d+)px/.exec(v)?.[1] ?? 10); },
    get font() { return `${px}px`; },
    fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left", textBaseline: "alphabetic",
    clearRect() {}, fillRect() {}, beginPath() {}, arc() {}, stroke() {},
    fillText(t: string) { texts.push(t); },
    measureText(t: string) { return { width: t.length * px * 0.55 }; },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const base: CardSpec = { template: "title", fields: {}, bg: "#0f2b26", accent: "#d9823b", text: "#ffffff" };

describe("Studio cards", () => {
  it("draws every template's text, in both orientations", () => {
    const cases: CardSpec[] = [
      { ...base, template: "title", fields: { kicker: "Nov 16-22", title: "One week in November", subtitle: "36 filings" } },
      { ...base, template: "data", fields: { title: "Boeing", label1: "The announcement", body1: "Shrink by 5 percent", source: "Sources: memo" } },
      { ...base, template: "number", fields: { number: "36", title: "One week", subtitle: "filings" } },
      { ...base, template: "namebar", fields: { title: "Four rounds, still no offer", subtitle: "Serena Smith" } },
      { ...base, template: "credit", fields: { title: "@user — Arlington, TX" } },
    ];
    for (const orientation of ["landscape", "portrait"] as const) {
      for (const card of cases) {
        const { ctx, texts } = mockCtx();
        const { W, H } = frameSize(orientation);
        drawCard(ctx, card, W, H);
        const all = texts.join(" | ").toLowerCase();
        for (const v of Object.values(card.fields)) expect(all).toContain(v.toLowerCase().split(" ")[0]);
      }
    }
  });
  it("wraps long lines and ellipsises past the limit", () => {
    const { ctx } = mockCtx();
    ctx.font = "100px x";
    const lines = wrapLines(ctx, "one two three four five six seven eight", 600, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith("…")).toBe(true);
  });
  it("knows when a card is ready and names it", () => {
    expect(cardReady({ ...base, fields: {} })).toBe(false);
    expect(cardReady({ ...base, template: "number", fields: { number: "36" } })).toBe(true);
    expect(cardReady({ ...base, template: "data", fields: { title: "X" } })).toBe(false);
    expect(cardName({ ...base, fields: { title: "Hello" } })).toBe("Title card: Hello");
  });
  it("restores cards on image overlays and drops bad data", () => {
    expect(normalizeCard({ template: "nope" })).toBeNull();
    const c = normalizeCard({ template: "credit", fields: { title: "x", junk: "y" }, bg: "red", accent: "#123456", text: "#ffffff" })!;
    expect(c.fields).toEqual({ title: "x" });
    expect(c.bg).toBe("#0f2b26");
    const o = normalizeOverlay({ kind: "image", objectPath: "/objects/uploads/u/c.png", x: 0, y: 0, width: 1, height: 1, card: c });
    expect(o?.card?.template).toBe("credit");
    expect(normalizeOverlay({ objectPath: "/v.mp4", card: c })?.card).toBeUndefined();
  });
});
