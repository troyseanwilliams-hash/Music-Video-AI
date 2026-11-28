import { describe, expect, it } from "vitest";
import { contentFrameFilter } from "./editorLayers.js";
import { VideoOverlaySchema } from "./editorLayersSchema.js";

const base = {
  id: "p", name: "Presenter", objectPath: "/objects/p.mp4", startSec: 0, durationSec: 5, trimStart: 0,
  x: 0, y: 0, width: 0.5, height: 1, layout: "custom", volume: 0, cornerRadius: 0, borderWidth: 0, borderColor: "#ffffff",
};

describe("presenter overlay schema", () => {
  it("accepts cover fit, a content frame and full-circle rounding", () => {
    const parsed = VideoOverlaySchema.parse({ ...base, fit: "cover", cornerRadius: 0.5, contentFrame: { x: 0.5, y: 0, width: 0.5, height: 1 } });
    expect(parsed.fit).toBe("cover");
    expect(parsed.contentFrame).toEqual({ x: 0.5, y: 0, width: 0.5, height: 1 });
  });

  it("still accepts legacy overlays without the new fields", () => {
    expect(VideoOverlaySchema.parse(base).fit).toBeUndefined();
  });

  it("rejects a content frame outside the video", () => {
    expect(() => VideoOverlaySchema.parse({ ...base, contentFrame: { x: 0.8, y: 0, width: 0.5, height: 1 } })).toThrow();
  });
});

describe("contentFrameFilter", () => {
  it("letterboxes the main video into the right half on black", () => {
    expect(contentFrameFilter({ x: 0.5, y: 0, width: 0.5, height: 1 }, 1920, 1080)).toBe(
      ",scale=960:1080:force_original_aspect_ratio=decrease,pad=960:1080:(ow-iw)/2:(oh-ih)/2:color=black,pad=1920:1080:960:0:color=black",
    );
  });

  it("keeps the frame inside the canvas", () => {
    const filter = contentFrameFilter({ x: 0, y: 0, width: 1, height: 0.5 }, 1080, 1920);
    expect(filter).toContain("pad=1080:1920:0:0");
    expect(filter).toContain("scale=1080:960");
  });
});
