import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./safeReturnPath.js";

describe("safeReturnPath", () => {
  it("keeps paths on this site", () => {
    expect(safeReturnPath("/holiday-card?resume=1")).toBe("/holiday-card?resume=1");
    expect(safeReturnPath("/pricing#plans")).toBe("/pricing#plans");
  });
  it("never sends people to another site or the API", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/a b", "javascript:alert(1)", "/api/logout", "", 42, null, "/" + "x".repeat(600)]) {
      expect(safeReturnPath(bad)).toBe("/dashboard");
    }
  });
});
