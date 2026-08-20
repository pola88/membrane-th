import { describe, expect, it } from "vitest";
import { classifyRequirement } from "../src/classify.js";

// Same limits throughout: Initial=30,000 / Maintenance=39,000 / Liquidation=48,000 USDC.
const limits = {
  initial: { amount: 30_000, asset: "USDC" },
  maintenance: { amount: 39_000, asset: "USDC" },
  liquidation: { amount: 48_000, asset: "USDC" },
};

describe("classifyRequirement (spec rules 1-4)", () => {
  it("below initial -> GOOD_STANDING", () => {
    expect(classifyRequirement({ amount: 29_999, asset: "USDC" }, limits)).toBe("GOOD_STANDING");
  });

  it("at or above initial and below maintenance -> NEAR_MARGIN", () => {
    expect(classifyRequirement({ amount: 30_000, asset: "USDC" }, limits)).toBe("NEAR_MARGIN");
    expect(classifyRequirement({ amount: 38_999, asset: "USDC" }, limits)).toBe("NEAR_MARGIN");
  });

  it("at or above maintenance and below liquidation -> MAINTENANCE_MARGIN_CALL", () => {
    expect(classifyRequirement({ amount: 39_000, asset: "USDC" }, limits)).toBe("MAINTENANCE_MARGIN_CALL");
    expect(classifyRequirement({ amount: 47_999, asset: "USDC" }, limits)).toBe("MAINTENANCE_MARGIN_CALL");
  });

  it("at or above liquidation -> LIQUIDATION", () => {
    expect(classifyRequirement({ amount: 48_000, asset: "USDC" }, limits)).toBe("LIQUIDATION");
    expect(classifyRequirement({ amount: 1_000_000, asset: "USDC" }, limits)).toBe("LIQUIDATION");
  });

  it("matches the worked example: requirement 42,000 -> MAINTENANCE_MARGIN_CALL", () => {
    expect(classifyRequirement({ amount: 42_000, asset: "USDC" }, limits)).toBe("MAINTENANCE_MARGIN_CALL");
  });

  describe("precedence when LTVs (and therefore limits) are equal", () => {
    // Spec: "the more severe status wins: Liquidation takes precedence over
    // Maintenance, and Maintenance over Initial."
    const tiedLimits = {
      initial: { amount: 30_000, asset: "USDC" },
      maintenance: { amount: 30_000, asset: "USDC" },
      liquidation: { amount: 30_000, asset: "USDC" },
    };

    it("a requirement landing exactly on all three tied limits -> LIQUIDATION", () => {
      expect(classifyRequirement({ amount: 30_000, asset: "USDC" }, tiedLimits)).toBe("LIQUIDATION");
    });

    it("just below the tied limits -> GOOD_STANDING", () => {
      expect(classifyRequirement({ amount: 29_999, asset: "USDC" }, tiedLimits)).toBe("GOOD_STANDING");
    });

    it("maintenance tied with liquidation, initial lower -> landing on the tie is LIQUIDATION", () => {
      const partiallyTied = {
        initial: { amount: 30_000, asset: "USDC" },
        maintenance: { amount: 40_000, asset: "USDC" },
        liquidation: { amount: 40_000, asset: "USDC" },
      };
      expect(classifyRequirement({ amount: 40_000, asset: "USDC" }, partiallyTied)).toBe("LIQUIDATION");
    });
  });
});
