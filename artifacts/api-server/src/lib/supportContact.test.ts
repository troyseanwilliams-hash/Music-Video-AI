import { describe, expect, it } from "vitest";
import { SupportContactBody } from "./supportContact.js";

describe("SupportContactBody", () => {
  it("accepts a visitor message and trims it", () => {
    const parsed = SupportContactBody.parse({
      email: " pat@example.com ",
      subject: " Question ",
      message: " Do plans renew? ",
    });
    expect(parsed).toMatchObject({
      email: "pat@example.com",
      subject: "Question",
      message: "Do plans renew?",
      category: "other",
      name: "",
      website: "",
    });
  });

  it("falls back to 'other' for an unknown topic", () => {
    const parsed = SupportContactBody.parse({
      email: "pat@example.com", subject: "Hi", message: "Hello", category: "hacking",
    });
    expect(parsed.category).toBe("other");
  });

  it("rejects a missing email, subject or message", () => {
    expect(SupportContactBody.safeParse({ subject: "Hi", message: "Hello" }).success).toBe(false);
    expect(SupportContactBody.safeParse({ email: "pat@example.com", subject: " ", message: "Hello" }).success).toBe(false);
    expect(SupportContactBody.safeParse({ email: "pat@example.com", subject: "Hi", message: "" }).success).toBe(false);
  });

  it("rejects an over-long message", () => {
    const r = SupportContactBody.safeParse({
      email: "pat@example.com", subject: "Hi", message: "x".repeat(5001),
    });
    expect(r.success).toBe(false);
  });
});
