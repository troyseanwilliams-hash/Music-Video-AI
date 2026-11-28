import { describe, expect, it } from "vitest";
import { dueAlerts, withLowFlag, type ProviderBalance } from "./providerBalances.js";

const b = (p: Partial<ProviderBalance>): ProviderBalance => ({ provider: "Runway", ok: true, dashboard: "x", ...p });

describe("provider balance alerts", () => {
  it("flags balances at or below the threshold", () => {
    expect(withLowFlag(b({ remaining: 999, threshold: 1000 })).low).toBe(true);
    expect(withLowFlag(b({ remaining: 1000, threshold: 1000 })).low).toBe(true);
    expect(withLowFlag(b({ remaining: 2095, threshold: 1000 })).low).toBe(false);
  });
  it("alerts on low or failed checks only", () => {
    const due = dueAlerts([b({ provider: "A", low: true }), b({ provider: "B", low: false }), b({ provider: "C", ok: false })]);
    expect(due.map((d) => d.provider)).toEqual(["A", "C"]);
  });
});
