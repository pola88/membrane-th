import { describe, expect, it } from "vitest";
import { computeLimits } from "../src/limits.js";

describe("computeLimits", () => {
  // Worked example from the spec (p.3-4):
  // 2 BTC @ 30,000 USDC/BTC = 60,000 USDC collateral value.
  // Initial 50% / Maintenance 65% / Liquidation 80%.
  it("derives limit = collateral value × LTV, per the worked example", () => {
    const collateralValue = { amount: 60_000, asset: "USDC" };
    const limits = computeLimits(collateralValue, {
      initial: 0.5,
      maintenance: 0.65,
      liquidation: 0.8,
    });

    expect(limits.initial).toEqual({ amount: 30_000, asset: "USDC" });
    expect(limits.maintenance).toEqual({ amount: 39_000, asset: "USDC" });
    expect(limits.liquidation).toEqual({ amount: 48_000, asset: "USDC" });
  });

  it("keeps limits denominated in the collateral value's asset", () => {
    const limits = computeLimits({ amount: 1000, asset: "EUR" }, {
      initial: 0.1,
      maintenance: 0.2,
      liquidation: 0.3,
    });
    expect(limits.initial.asset).toBe("EUR");
    expect(limits.maintenance.asset).toBe("EUR");
    expect(limits.liquidation.asset).toBe("EUR");
  });
});
