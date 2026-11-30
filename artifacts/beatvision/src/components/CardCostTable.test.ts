import { describe, expect, it } from "vitest";
import { CARD_COST_EXAMPLES } from "./CardCostTable";

describe("video card cost examples", () => {
  it("match the server's charges", () => {
    expect(CARD_COST_EXAMPLES.map((e) => [e.noPlan, e.withPlan])).toEqual([
      [10, 0],
      [15, 5],
      [21, 11],
      [15, 5],
      [42, 32],
    ]);
  });
});
