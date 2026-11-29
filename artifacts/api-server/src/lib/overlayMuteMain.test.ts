import { describe, expect, it } from "vitest";
import { mainMuteFilter, mainMuteWindows } from "./editorLayers.js";
import { VideoOverlaySchema } from "./editorLayersSchema.js";

describe("overlay mutes the main video", () => {
  it("collects windows only for video overlays set to mute", () => {
    expect(mainMuteWindows([
      { kind: "video", muteMain: true, startSec: 12, durationSec: 8 },
      { kind: "video", muteMain: false, startSec: 0, durationSec: 5 },
      { kind: "image", muteMain: true, startSec: 30, durationSec: 4 },
      { muteMain: true, startSec: 2, durationSec: 3 },
    ])).toEqual([[2, 5], [12, 20]]);
  });
  it("builds a volume filter that is silent only inside the windows", () => {
    expect(mainMuteFilter([[2, 5], [12, 20]])).toBe("volume=enable='between(t,2.000,5.000)+between(t,12.000,20.000)':volume=0");
  });
  it("accepts the option on saved overlays", () => {
    const base = { id: "o1", name: "Clip", objectPath: "/objects/uploads/u/c.mp4", startSec: 0, durationSec: 5, x: 0, y: 0, width: 1, height: 1, layout: "center16x9", volume: 1 };
    expect(VideoOverlaySchema.safeParse({ ...base, muteMain: true }).success).toBe(true);
  });
});
