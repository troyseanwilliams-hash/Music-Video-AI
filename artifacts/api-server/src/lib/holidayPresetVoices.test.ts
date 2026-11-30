import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GREETING_LINES } from "./holidayGreetings.js";
import { NARRATION_VOICES } from "./narration.js";
import { allPresets, isPresetVoicePath, presetLine, presetScript, presetVoicePath, PRESET_VOICES } from "./holidayPresetVoices.js";

describe("ready-made card voices", () => {
  it("uses voices from the narration list", () => {
    const ids = new Set<string>(NARRATION_VOICES.map((v) => v.id));
    for (const group of Object.values(PRESET_VOICES)) for (const v of Object.values(group)) expect(ids.has(v.id)).toBe(true);
  });

  it("only records lines that belong to the theme", () => {
    const christmas = GREETING_LINES.find((l) => /christmas/i.test(l.text) && !l.occasion)!;
    expect(presetLine("classic", christmas.id)).not.toBeNull();
    expect(presetLine("hanukkah", christmas.id)).toBeNull();
    const birthday = GREETING_LINES.find((l) => l.occasion === "birthday")!;
    expect(presetLine("classic", birthday.id)).toBeNull();
    expect(presetLine("classic", 99999)).toBeNull();
  });

  it("recognises its own storage paths only", () => {
    const line = GREETING_LINES[0]!;
    expect(isPresetVoicePath(presetVoicePath("classic", line.id, "female"))).toBe(true);
    expect(isPresetVoicePath("/objects/holiday-voices/classic/99999-female.mp3")).toBe(false);
    expect(isPresetVoicePath("/objects/holiday-voices/../uploads/x/1-female.mp3")).toBe(false);
    expect(isPresetVoicePath("/objects/uploads/u1/1-female.mp3")).toBe(false);
  });

  it("covers every line in both voices", () => {
    const all = allPresets();
    expect(all.length).toBeGreaterThan(300);
    expect(all.every((p) => presetScript(p.line, p.theme).length <= 600)).toBe(true);
  });

  it("matches the lines the card page shows", () => {
    const web = readFileSync(fileURLToPath(new URL("../../../beatvision/src/lib/holidayGreetings.ts", import.meta.url)), "utf8");
    for (const line of GREETING_LINES) expect(web.includes(JSON.stringify(line.text).slice(1, -1)) || web.includes(line.text)).toBe(true);
  });
});
