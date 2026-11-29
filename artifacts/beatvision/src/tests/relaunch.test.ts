import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { CHANNEL_LANDINGS } from "../pages/channel-landing";
import { publicRouteSeo } from "../lib/routeSeo";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf-8");

describe("any-audio relaunch", () => {
  it("leads the homepage with the any-audio promise and four audio paths", () => {
    const home = read("../pages/home.tsx");
    expect(home).toContain("Turn any audio into");
    for (const id of ["song", "podcast", "story", "footage"]) expect(home).toContain(`id: "${id}"`);
    expect(home).toContain("Make your first video free");
  });

  it("groups tools under Create with Podcast Clips, then My Gallery, Pricing and Help", () => {
    const nav = read("../components/layout/Navbar.tsx");
    expect(nav).toContain('label: "Podcast Clips"');
    expect(nav).toContain('label: "My Gallery"');
    expect(nav).toContain('label: "Pricing"');
    expect(nav).toContain('label: "Help"');
    expect(nav).toContain('data-testid="nav-create"');
  });

  it("serves YouTube landing pages without the main menu, with their own titles", () => {
    const app = read("../App.tsx");
    expect(app).toContain('CHANNEL_LANDING_PATHS = new Set(["/nbnf", "/sot"])');
    expect(app).toContain("{!isChannelLanding && <Navbar />}");
    for (const page of Object.values(CHANNEL_LANDINGS)) {
      expect(publicRouteSeo[page.path]?.title).toBe(page.seoTitle);
      expect(page.steps).toHaveLength(3);
    }
  });
});
