import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { publicRouteSeo } from "./routeSeo";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const sitemapPaths = [...read("../../public/sitemap.xml").matchAll(/<loc>https:\/\/aibeatsync\.com([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
const rewrites = new Map([...read("../../.replit-artifact/artifact.toml").matchAll(/from = "([^"]+)"\s*\nto = "([^"]+)"/g)].map((m) => [m[1], m[2]]));

describe("sitemap pages are served with their own SEO", () => {
  it.each(sitemapPaths)("%s", (path) => {
    const seo = publicRouteSeo[path];
    expect(seo, `${path} needs an entry in publicRouteSeo`).toBeDefined();
    expect(seo.noindex, `${path} is noindex but listed in the sitemap`).toBeFalsy();
    expect(seo.path).toBe(path);
    if (path !== "/") expect(rewrites.get(path), `${path} needs a rewrite in artifact.toml`).toBe(`/seo${path}.html`);
  });

  it("puts every rewrite before the catch-all", () => {
    const keys = [...rewrites.keys()];
    expect(keys[keys.length - 1]).toBe("/*");
  });
});
