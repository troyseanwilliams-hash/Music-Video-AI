import { describe, expect, it } from "vitest";
import { normalizeBrandWatermark, serializeBrandWatermark } from "./BrandWatermarkPanel";

describe("Creator Studio watermark", () => {
  it("keeps a valid text watermark", () => {
    expect(normalizeBrandWatermark({ kind: "text", text: "StrangeOrTrue", position: "bottom-right", opacity: 0.8, size: 0.04 }))
      .toEqual({ kind: "text", text: "StrangeOrTrue", position: "bottom-right", opacity: 0.8, size: 0.04 });
  });
  it("drops watermarks that would show nothing", () => {
    expect(normalizeBrandWatermark({ kind: "text", text: " ", position: "top-left", opacity: 1, size: 0.05 })).toBeNull();
    expect(normalizeBrandWatermark({ kind: "image", position: "top-left", opacity: 1, size: 0.05 })).toBeNull();
    expect(normalizeBrandWatermark(null)).toBeNull();
  });
  it("clamps out-of-range values instead of failing a save", () => {
    expect(normalizeBrandWatermark({ kind: "image", objectPath: "/objects/uploads/u/l.png", position: "nowhere", opacity: 5, size: 0 }))
      .toEqual({ kind: "image", objectPath: "/objects/uploads/u/l.png", position: "bottom-right", opacity: 1, size: 0.02 });
  });
  it("trims text before saving", () => {
    expect(serializeBrandWatermark({ kind: "text", text: "  NBNF  ", position: "top-right", opacity: 1, size: 0.04 })?.text).toBe("NBNF");
  });
});
