import { describe, expect, it } from "vitest";
import { brandWatermarkGraph, brandWatermarksGraph, isRenderableWatermark, projectWatermarks, watermarkOffsets } from "./brandWatermark.js";
import { BrandWatermarkSchema } from "./editorLayersSchema.js";

describe("creator watermark", () => {
  it("places each corner with a 3% margin of the shorter side", () => {
    expect(watermarkOffsets("top-left", 1280, 720)).toEqual({ x: "22", y: "22" });
    expect(watermarkOffsets("bottom-right", 1280, 720)).toEqual({ x: "RIGHT-22", y: "BOTTOM-22" });
  });
  it("draws text from a file so any characters are safe", () => {
    const g = brandWatermarkGraph({ kind: "text", text: "Strange: 'or' True", position: "bottom-right", opacity: 0.8, size: 0.05 }, 1280, 720, "/tmp/x/wm.txt");
    expect(g).toContain("textfile='/tmp/x/wm.txt'");
    expect(g).toContain("fontsize=36");
    expect(g).toContain("x=w-text_w-22:y=h-text_h-22");
    expect(g).not.toContain("Strange");
  });
  it("scales and fades a logo", () => {
    const g = brandWatermarkGraph({ kind: "image", objectPath: "/objects/uploads/u/logo.png", position: "top-right", opacity: 0.5, size: 0.1 }, 1920, 1080, "unused");
    expect(g).toContain("scale=-2:108");
    expect(g).toContain("colorchannelmixer=aa=0.500");
    expect(g).toContain("overlay=x=main_w-overlay_w-32:y=32");
  });
  it("skips empty watermarks", () => {
    expect(isRenderableWatermark({ kind: "text", text: "  ", position: "top-left", opacity: 1, size: 0.05 })).toBe(false);
    expect(isRenderableWatermark({ kind: "image", position: "top-left", opacity: 1, size: 0.05 })).toBe(false);
    expect(isRenderableWatermark(null)).toBe(false);
  });
  it("validates saved watermarks", () => {
    expect(BrandWatermarkSchema.safeParse({ kind: "text", text: "NBNF", position: "top-right", opacity: 1, size: 0.04 }).success).toBe(true);
    expect(BrandWatermarkSchema.safeParse({ kind: "text", position: "top-right", opacity: 1, size: 0.04 }).success).toBe(false);
    expect(BrandWatermarkSchema.safeParse({ kind: "image", position: "top-right", opacity: 1, size: 0.04 }).success).toBe(false);
    expect(BrandWatermarkSchema.safeParse({ kind: "text", text: "x", position: "middle", opacity: 1, size: 0.04 }).success).toBe(false);
    expect(BrandWatermarkSchema.safeParse({ kind: "text", text: "x", position: "top-left", opacity: 1, size: 0.5 }).success).toBe(false);
  });

  it("stamps a logo top left and a channel name bottom right in one pass", () => {
    const g = brandWatermarksGraph([
      { kind: "image", objectPath: "/objects/uploads/u/logo.png", position: "top-left", opacity: 1, size: 0.1 },
      { kind: "text", text: "StrangeOrTrue", position: "bottom-right", opacity: 0.8, size: 0.05 },
    ], 1920, 1080, ["", "/tmp/x/wm-1.txt"]);
    expect(g).toContain("[1:v]scale=-2:108");
    expect(g).toContain("[0:v][bl0]overlay=x=32:y=32");
    expect(g).toContain("[bw0]drawtext=textfile='/tmp/x/wm-1.txt'");
    expect(g).toContain("x=w-text_w-32:y=h-text_h-32[out]");
  });
  it("combines the list with an older single watermark", () => {
    const a = { kind: "text" as const, text: "A", position: "top-left" as const, opacity: 1, size: 0.05 };
    const b = { ...a, text: "B" };
    expect(projectWatermarks({ brandWatermarks: [a], brandWatermark: b }).map((w) => w.text)).toEqual(["A", "B"]);
  });
});
