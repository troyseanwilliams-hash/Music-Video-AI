// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { buildAuthUrl, getAuthIntent } from "./authIntent";

const STASH_KEY = "bv-meta-pending-purchase";

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  delete window.fbq;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.fbq;
});

describe("Meta Pixel helper", () => {
  it("skips the initial page view and repeat paths", async () => {
    const pixel = await import("./metaPixel");
    const fbq = window.fbq = vi.fn();
    pixel.metaPageView("/");
    pixel.metaPageView("/");
    expect(fbq).not.toHaveBeenCalled();
    pixel.metaPageView("/pricing");
    pixel.metaPageView("/pricing");
    pixel.metaPageView("/gift");
    expect(fbq.mock.calls).toEqual([["track", "PageView"], ["track", "PageView"]]);
  });

  it("sends registration and creation events without user content", async () => {
    const pixel = await import("./metaPixel");
    const fbq = window.fbq = vi.fn();
    pixel.metaCompleteRegistration();
    for (const type of ["video", "image_pack", "soundtrack", "podcast", "card"]) {
      pixel.metaStartCreation(type);
    }
    expect(fbq.mock.calls).toEqual([
      ["track", "CompleteRegistration"],
      ...["video", "image_pack", "soundtrack", "podcast", "card"].map(
        (type) => ["trackCustom", "StartCreation", { content_type: type }],
      ),
    ]);
  });

  it("stashes the checkout price in dollars and consumes it on success", async () => {
    const pixel = await import("./metaPixel");
    const fbq = window.fbq = vi.fn();
    pixel.metaInitiateCheckout("starter", 9.99);
    expect(fbq).toHaveBeenLastCalledWith("track", "InitiateCheckout", {
      content_name: "starter", currency: "USD", value: 9.99,
    });
    pixel.metaPurchase();
    expect(fbq).toHaveBeenLastCalledWith("track", "Purchase", {
      content_name: "starter", currency: "USD", value: 9.99,
    });
    expect(sessionStorage.getItem(STASH_KEY)).toBeNull();
  });

  it.each([undefined, NaN, Infinity])("omits an unknown or invalid checkout amount: %s", async (value) => {
    const pixel = await import("./metaPixel");
    const fbq = window.fbq = vi.fn();
    pixel.metaInitiateCheckout("pro", value);
    expect(fbq).toHaveBeenLastCalledWith("track", "InitiateCheckout", {
      content_name: "pro", currency: "USD",
    });
  });

  it("uses purchase defaults when no checkout is stashed or storage is malformed", async () => {
    const pixel = await import("./metaPixel");
    const fbq = window.fbq = vi.fn();
    pixel.metaPurchase();
    expect(fbq).toHaveBeenLastCalledWith("track", "Purchase", { currency: "USD", value: 0 });
    sessionStorage.setItem(STASH_KEY, "{broken");
    expect(() => pixel.metaPurchase()).not.toThrow();
    expect(fbq).toHaveBeenLastCalledWith("track", "Purchase", { currency: "USD", value: 0 });
  });

  it("never throws if the pixel is missing or throws", async () => {
    const pixel = await import("./metaPixel");
    const exercise = () => {
      pixel.metaPageView("/");
      pixel.metaPageView("/pricing");
      pixel.metaCompleteRegistration();
      pixel.metaStartCreation("card");
      pixel.metaInitiateCheckout("pro", 29);
      pixel.metaPurchase();
    };
    expect(exercise).not.toThrow();
    window.fbq = () => { throw new Error("blocked"); };
    expect(exercise).not.toThrow();
  });

  it("never throws if session storage is blocked", async () => {
    const pixel = await import("./metaPixel");
    vi.stubGlobal("sessionStorage", {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
    });
    expect(() => pixel.metaInitiateCheckout("pro", 29)).not.toThrow();
    expect(() => pixel.metaPurchase()).not.toThrow();
  });
});

describe("Meta Pixel installation", () => {
  it("loads the base pixel exactly once after theme boot", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html.match(/connect\.facebook\.net\/en_US\/fbevents\.js/g)).toHaveLength(1);
    expect(html).toContain("fbq('init', '1664308058500239')");
    expect(html.match(/fbq\('track', 'PageView'\)/g)).toHaveLength(1);
    expect(html.indexOf("<!-- Theme boot:")).toBeLessThan(html.indexOf("<!-- Meta Pixel Code -->"));
    expect(html).toContain("https://www.facebook.com/tr?id=1664308058500239&ev=PageView&noscript=1");
  });

  it.each(["/holiday-card?resume=1", "/gift?code=EXAMPLE"])(
    "preserves the card destination %s through login and signup",
    (returnTo) => {
      for (const route of ["/register", "/login"] as const) {
        const url = buildAuthUrl(route, { returnTo });
        expect(getAuthIntent(url.slice(url.indexOf("?"))).returnTo).toBe(returnTo);
      }
    },
  );
});
