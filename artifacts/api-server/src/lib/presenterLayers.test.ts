import { describe, expect, it } from "vitest";
import { contentFrameFilter, contentFrameGraph } from "./editorLayers.js";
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

describe("cover framing", () => {
  it("defaults to a centred, unzoomed crop", async () => {
    const { coverFilter } = await import("./editorLayers.js");
    expect(coverFilter(364, 364, {})).toBe("scale=364:364:force_original_aspect_ratio=increase,crop=364:364:(iw-364)*0.500000:(ih-364)*0.500000,format=rgba");
  });
  it("zooms in and keeps the focus point in view", async () => {
    const { coverFilter } = await import("./editorLayers.js");
    expect(coverFilter(364, 364, { focusX: 0.5, focusY: 0.2, zoom: 2 })).toBe("scale=728:728:force_original_aspect_ratio=increase,crop=364:364:(iw-364)*0.500000:(ih-364)*0.200000,format=rgba");
    expect(coverFilter(364, 364, { zoom: 9, focusX: -1 })).toContain("scale=1092:1092");
  });
});

describe("contentFrameGraph", () => {
  it("fits the main video in the frame over a blurred full-frame backdrop", () => {
    const g = contentFrameGraph("[0:v]setsar=1", { x: 0.52, y: 0.1, width: 0.44, height: 0.8 }, 1920, 1080);
    expect(g[0]).toBe("[0:v]setsar=1,split=2[mfg][mbg]");
    expect(g[1]).toContain("scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur");
    expect(g[2]).toBe("[mfg]scale=844:864:force_original_aspect_ratio=decrease[mfit]");
    expect(g[3]).toBe("[mblur][mfit]overlay=x=998+(844-w)/2:y=108+(864-h)/2[v0]");
  });
});
