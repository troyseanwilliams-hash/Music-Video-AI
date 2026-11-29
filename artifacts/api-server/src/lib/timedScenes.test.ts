import { describe, expect, it } from "vitest";
import { parseRequestedLengthSeconds } from "./promptBuilder.js";

describe("parseRequestedLengthSeconds", () => {
  it("reads minutes and seconds written in the idea", () => {
    expect(parseRequestedLengthSeconds("a movie about a sick dog that is 3 minutes long")).toBe(180);
    expect(parseRequestedLengthSeconds("a 90 second ad")).toBe(90);
    expect(parseRequestedLengthSeconds("2 min recap")).toBe(120);
    expect(parseRequestedLengthSeconds("1.5-minute teaser")).toBe(90);
  });
  it("returns null when no length is given", () => {
    expect(parseRequestedLengthSeconds("a story about a sick dog")).toBeNull();
  });
});
