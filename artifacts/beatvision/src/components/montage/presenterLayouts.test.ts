import { describe, expect, it } from "vitest";
import {
  activeContentFrame,
  contentFrameStyle,
  normalizeOverlay,
  PRESENTER_LAYOUTS,
  presenterLayout,
  type VideoOverlay,
} from "./overlayTypes";

const FRAME = { landscape: { W: 1920, H: 1080 }, portrait: { W: 1080, H: 1920 } } as const;

describe("presenter layouts", () => {
  for (const orientation of ["landscape", "portrait"] as const) {
    it(`keeps every ${orientation} layout inside the frame`, () => {
      for (const { id } of PRESENTER_LAYOUTS) {
        const p = presenterLayout(id, orientation);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + p.width).toBeLessThanOrEqual(1.0001);
        expect(p.y + p.height).toBeLessThanOrEqual(1.0001);
        expect(p.fit).toBe("cover");
        if (p.contentFrame) {
          expect(p.contentFrame.x + p.contentFrame.width).toBeLessThanOrEqual(1.0001);
          expect(p.contentFrame.y + p.contentFrame.height).toBeLessThanOrEqual(1.0001);
        }
      }
    });

    it(`makes the ${orientation} corner circle pixel-square`, () => {
      const { W, H } = FRAME[orientation];
      const p = presenterLayout("pipCircle", orientation);
      expect(Math.abs(p.width * W - p.height * H)).toBeLessThan(2);
      expect(p.cornerRadius).toBe(0.5);
    });

    it(`makes the ${orientation} corner window 16:9`, () => {
      const { W, H } = FRAME[orientation];
      const p = presenterLayout("pipBox", orientation);
      expect((p.width * W) / (p.height * H)).toBeCloseTo(16 / 9, 2);
    });
  }

  it("puts the presenter and content side by side in landscape split", () => {
    const p = presenterLayout("split", "landscape");
    expect(p).toMatchObject({ x: 0.04, width: 0.44, contentFrame: { x: 0.52, width: 0.44 } });
    expect(p.x + p.width).toBeLessThanOrEqual(p.contentFrame!.x);
  });

  it("stacks content above the presenter", () => {
    const p = presenterLayout("stacked", "portrait");
    expect(p).toMatchObject({ y: 0.53, height: 0.42, contentFrame: { y: 0.05, height: 0.42 } });
  });
});

describe("overlay normalization", () => {
  const raw = {
    objectPath: "/objects/p.mp4", x: 0, y: 0, width: 0.5, height: 1, cornerRadius: 0.5,
    fit: "cover", contentFrame: { x: 0.5, y: 0, width: 0.5, height: 1 },
  };

  it("keeps fill mode, content frame and full-circle rounding", () => {
    const o = normalizeOverlay(raw)!;
    expect(o.fit).toBe("cover");
    expect(o.contentFrame).toEqual({ x: 0.5, y: 0, width: 0.5, height: 1 });
    expect(o.cornerRadius).toBe(0.5);
  });

  it("drops unknown fit values and clamps frames into the video", () => {
    const o = normalizeOverlay({ ...raw, fit: "stretch", contentFrame: { x: 0.9, y: 0, width: 0.5, height: 1 } })!;
    expect(o.fit).toBeUndefined();
    expect(o.contentFrame!.x + o.contentFrame!.width).toBeLessThanOrEqual(1);
  });

  it("finds the frame only while the presenter is on screen", () => {
    const o = { ...normalizeOverlay(raw)!, startSec: 2, durationSec: 3 } as VideoOverlay;
    expect(activeContentFrame([o], 1)).toBeNull();
    expect(activeContentFrame([o], 3)).toEqual(o.contentFrame);
    expect(contentFrameStyle(activeContentFrame([o], 3))).toEqual({ left: "50%", top: "0%", width: "50%", height: "100%" });
    expect(contentFrameStyle(null)).toEqual({ left: "0%", top: "0%", width: "100%", height: "100%" });
  });
});
