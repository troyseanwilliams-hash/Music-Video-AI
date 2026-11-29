import { describe, expect, it } from "vitest";
import { createApplyLimiter, PartnerApplicationBody } from "./partnerApplication.js";

const base = { name: "Sam Lee", email: "sam@example.com", channelUrl: "https://www.youtube.com/@SamMakesThings", subscribers: "10,000–100,000" };

describe("partner applications", () => {
  it("accepts YouTube channel links", () => {
    expect(PartnerApplicationBody.safeParse(base).success).toBe(true);
    expect(PartnerApplicationBody.safeParse({ ...base, channelUrl: "https://youtube.com/channel/UC1234567890abcdef" }).success).toBe(true);
  });
  it("requires a subscriber range of at least 1,000", () => {
    expect(PartnerApplicationBody.safeParse({ ...base, subscribers: "500" }).success).toBe(false);
    expect(PartnerApplicationBody.safeParse({ ...base, subscribers: undefined }).success).toBe(false);
  });
  it("rejects other links", () => {
    expect(PartnerApplicationBody.safeParse({ ...base, channelUrl: "https://evil.example/@x" }).success).toBe(false);
    expect(PartnerApplicationBody.safeParse({ ...base, channelUrl: "javascript:alert(1)" }).success).toBe(false);
  });
  it("limits repeat applications", () => {
    const allow = createApplyLimiter(2, () => 1000);
    expect(allow("ip")).toBe(true);
    expect(allow("ip")).toBe(true);
    expect(allow("ip")).toBe(false);
    expect(allow("other")).toBe(true);
  });
});
