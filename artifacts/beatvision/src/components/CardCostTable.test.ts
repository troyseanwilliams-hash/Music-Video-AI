import { describe, expect, it } from "vitest";
import { CARD_COST_EXAMPLES } from "./CardCostTable";

describe("video card cost examples", () => {
  it("match the server's charges", () => {
    expect(CARD_COST_EXAMPLES.map((e) => [e.firstCard, e.laterFreeTier, e.withPlanOrPack])).toEqual([
      [0, 10, 0],
      [0, 10, 0],
      [5, 15, 5],
      [11, 21, 11],
      [5, 15, 5],
      [32, 42, 32],
    ]);
  });
});
