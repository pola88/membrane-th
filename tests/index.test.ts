import { describe, expect, it } from "vitest";
import { CaValidationError, PriceConversionError, computeCaStatus } from "../src/index.js";
import type { CollateralArrangementSnapshot } from "../src/types.js";
import { fixedPriceProvider } from "./helpers.js";

// Worked example from the spec (p.3-4).
const priceProvider = fixedPriceProvider("BTC", "USDC", 30_000);

const baseCa: CollateralArrangementSnapshot = {
  collateralBalance: { amount: 2, asset: "BTC" },
  requirement: { amount: 42_000, asset: "USDC" },
  ltvs: { initial: 0.5, maintenance: 0.65, liquidation: 0.8 },
  previousStatus: "GOOD_STANDING",
};

describe("computeCaStatus — worked example", () => {
  it("ordinary recompute at 42,000 USDC -> MAINTENANCE_MARGIN_CALL", () => {
    const result = computeCaStatus({ ca: baseCa, event: "RECOMPUTE", priceProvider });
    expect(result.status).toBe("MAINTENANCE_MARGIN_CALL");
    expect(result.collateralValue).toEqual({ amount: 60_000, asset: "USDC" });
    expect(result.limits).toEqual({
      initial: { amount: 30_000, asset: "USDC" },
      maintenance: { amount: 39_000, asset: "USDC" },
      liquidation: { amount: 48_000, asset: "USDC" },
    });
  });

  it("a just-linked CA at the same 42,000 USDC -> INITIAL_MARGIN_CALL, not MAINTENANCE_MARGIN_CALL", () => {
    const result = computeCaStatus({ ca: baseCa, event: "LINK", priceProvider });
    expect(result.status).toBe("INITIAL_MARGIN_CALL");
  });
});

describe("computeCaStatus — result metadata", () => {
  it("reports changed: false when the status does not move", () => {
    const ca = { ...baseCa, requirement: { amount: 20_000, asset: "USDC" }, previousStatus: "GOOD_STANDING" as const };
    const result = computeCaStatus({ ca, event: "RECOMPUTE", priceProvider });
    expect(result.status).toBe("GOOD_STANDING");
    expect(result.previousStatus).toBe("GOOD_STANDING");
    expect(result.changed).toBe(false);
  });

  it("reports changed: true when the status moves", () => {
    const result = computeCaStatus({ ca: baseCa, event: "RECOMPUTE", priceProvider });
    expect(result.previousStatus).toBe("GOOD_STANDING");
    expect(result.status).toBe("MAINTENANCE_MARGIN_CALL");
    expect(result.changed).toBe(true);
  });
});

describe("computeCaStatus — end-to-end lifecycle (link -> sticky ceiling -> recovery)", () => {
  it("a link that would be Liquidation-severity is capped at INITIAL_MARGIN_CALL, and a subsequent worsening recompute stays capped there", () => {
    const linked = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 50_000, asset: "USDC" }, previousStatus: "GOOD_STANDING" },
      event: "LINK",
      priceProvider,
    });
    expect(linked.status).toBe("INITIAL_MARGIN_CALL");

    const worsened = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 55_000, asset: "USDC" }, previousStatus: linked.status },
      event: "RECOMPUTE",
      priceProvider,
    });
    // Assumption (see README): rule 6 is a sticky ceiling — an ordinary
    // recompute can never promote INITIAL_MARGIN_CALL straight to
    // MAINTENANCE_MARGIN_CALL/LIQUIDATION, even though the raw requirement
    // (55,000) is past the liquidation limit (48,000).
    expect(worsened.status).toBe("INITIAL_MARGIN_CALL");

    const recovered = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 10_000, asset: "USDC" }, previousStatus: worsened.status },
      event: "RECOMPUTE",
      priceProvider,
    });
    expect(recovered.status).toBe("GOOD_STANDING");

    // Only after leaving INITIAL_MARGIN_CALL can a later recompute reach
    // MAINTENANCE_MARGIN_CALL/LIQUIDATION directly.
    const relapsed = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 55_000, asset: "USDC" }, previousStatus: recovered.status },
      event: "RECOMPUTE",
      priceProvider,
    });
    expect(relapsed.status).toBe("LIQUIDATION");
  });

  it("a Liquidation CA does not recover on link, and stays Liquidation until requirement drops below the initial limit", () => {
    const stillBad = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 55_000, asset: "USDC" }, previousStatus: "LIQUIDATION" },
      event: "LINK",
      priceProvider,
    });
    expect(stillBad.status).toBe("LIQUIDATION");

    const partiallyImproved = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 35_000, asset: "USDC" }, previousStatus: "LIQUIDATION" },
      event: "RECOMPUTE",
      priceProvider,
    });
    // 35,000 is above the initial limit (30,000) -> stays out of Good Standing (rule 7).
    expect(partiallyImproved.status).toBe("NEAR_MARGIN");

    const recovered = computeCaStatus({
      ca: { ...baseCa, requirement: { amount: 25_000, asset: "USDC" }, previousStatus: "LIQUIDATION" },
      event: "RECOMPUTE",
      priceProvider,
    });
    expect(recovered.status).toBe("GOOD_STANDING");
  });
});

describe("computeCaStatus — error handling", () => {
  it("throws CaValidationError for an invalid snapshot instead of computing garbage", () => {
    const invalidCa = { ...baseCa, ltvs: { initial: 0.9, maintenance: 0.5, liquidation: 0.8 } };
    expect(() => computeCaStatus({ ca: invalidCa, event: "RECOMPUTE", priceProvider })).toThrow(
      CaValidationError,
    );
  });

  it("wraps a PriceProvider failure in PriceConversionError", () => {
    const eurCollateral = { ...baseCa, collateralBalance: { amount: 2, asset: "EUR" } };
    try {
      computeCaStatus({ ca: eurCollateral, event: "RECOMPUTE", priceProvider });
      expect.fail("expected computeCaStatus to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(PriceConversionError);
      const priceError = err as PriceConversionError;
      expect(priceError.from).toBe("EUR");
      expect(priceError.to).toBe("USDC");
      expect(priceError.cause).toBeInstanceOf(Error);
    }
  });

  describe("a buggy PriceProvider that doesn't throw but returns garbage", () => {
    const brokenResults = [
      { amount: NaN, asset: "USDC" },
      { amount: Infinity, asset: "USDC" },
      { amount: -60_000, asset: "USDC" },
      { amount: 60_000, asset: "BTC" }, // wrong asset — still denominated in the collateral's own asset
    ];

    for (const badResult of brokenResults) {
      it(`rejects convert() returning ${JSON.stringify(badResult)}`, () => {
        const brokenProvider = { convert: () => badResult };
        expect(() =>
          computeCaStatus({ ca: baseCa, event: "RECOMPUTE", priceProvider: brokenProvider }),
        ).toThrow(PriceConversionError);
      });
    }
  });
});
