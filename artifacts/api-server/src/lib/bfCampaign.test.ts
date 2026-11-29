import { describe, expect, it } from "vitest";
import { BF_MAILING_ADDRESS, bfEmailHtml, bfEmailText, bfSubject, bfVariantFor } from "./bfCampaign.js";

describe("Cyber Monday email", () => {
  it("gives paying subscribers the news without a new-customer code", () => {
    expect(bfVariantFor("active")).toBe("subscriber");
    expect(bfVariantFor("past_due")).toBe("subscriber");
    for (const s of ["none", "trial", "trialing", "cancelled", null]) expect(bfVariantFor(s)).toBe("offer");
    expect(bfEmailHtml({ variant: "subscriber", unsubUrl: "u" })).not.toContain("CYBERMONDAY40");
    expect(bfEmailHtml({ variant: "offer", unsubUrl: "u" })).toContain("CYBERMONDAY40");
    expect(bfSubject("offer")).toContain("40%");
    expect(bfSubject("subscriber")).not.toContain("40%");
    expect(bfSubject("offer")).toMatch(/holiday video card/i);
    expect(bfEmailHtml({ variant: "offer", unsubUrl: "u" })).toContain("email-holiday-card.jpg");
  });
  it("always includes the unsubscribe link and mailing address", () => {
    for (const variant of ["offer", "subscriber"] as const) {
      const html = bfEmailHtml({ variant, unsubUrl: "https://aibeatsync.com/api/email/unsubscribe?uid=1&token=t" });
      expect(html).toContain("https://aibeatsync.com/api/email/unsubscribe?uid=1&token=t");
      expect(html).toContain("945 Ironwood Dr");
      expect(bfEmailText(variant, "U")).toContain(BF_MAILING_ADDRESS);
    }
  });
  it("escapes names", () => {
    expect(bfEmailHtml({ variant: "offer", unsubUrl: "u", firstName: "<b>Al</b>" })).toContain("Hi &lt;b&gt;Al&lt;/b&gt;,");
    expect(bfEmailHtml({ variant: "offer", unsubUrl: "u", firstName: "" })).toContain("Hi there,");
  });
});

describe("holiday cards in the email", () => {
  it("links to the holiday card page in both versions", async () => {
    const { bfEmailHtml: html, bfEmailText: text } = await import("./bfCampaign.js");
    for (const variant of ["offer", "subscriber"] as const) {
      expect(html({ variant, unsubUrl: "u" })).toContain("https://aibeatsync.com/holiday-card?");
      expect(text(variant, "u")).toContain("/holiday-card?");
    }
    expect(text("offer", "u")).toContain("Your first card is free.");
  });
});

describe("BF email reflects the current card features", () => {
  it("mentions recording your own voice, the new occasions, and no outdated mark wording", () => {
    for (const variant of ["offer", "subscriber"] as const) {
      const html = bfEmailHtml({ variant, unsubUrl: "u" });
      const text = bfEmailText(variant, "u");
      for (const body of [html, text]) {
        expect(body).toContain("record your own voice");
        expect(body).toMatch(/birthdays or Valentine/);
        expect(body).not.toContain("AIBeatSync mark");
      }
    }
  });
});
