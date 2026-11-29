import { describe, expect, it } from "vitest";
import { nextFreeCorner, normalizeBrandWatermarks, serializeBrandWatermarks } from "./BrandWatermarkPanel";

const logo = { kind: "image" as const, objectPath: "/objects/uploads/u/logo.png", position: "top-left" as const, opacity: 1, size: 0.08 };
const name = { kind: "text" as const, text: "StrangeOrTrue", position: "bottom-right" as const, opacity: 0.8, size: 0.04 };

describe("multiple watermarks", () => {
  it("keeps a logo and a channel name together", () => {
    expect(normalizeBrandWatermarks([logo, name])).toEqual([logo, name]);
  });
  it("folds in the single watermark older projects saved", () => {
    expect(normalizeBrandWatermarks(undefined, name)).toEqual([name]);
  });
  it("drops empty marks and caps the list at four", () => {
    expect(serializeBrandWatermarks([name, { ...name, text: "  " }])).toEqual([name]);
    expect(normalizeBrandWatermarks([name, name, name, name, name])).toHaveLength(4);
  });
  it("puts a new mark in a free corner", () => {
    expect(nextFreeCorner([name])).toBe("top-left");
    expect(nextFreeCorner([name, logo])).toBe("top-right");
  });
});
