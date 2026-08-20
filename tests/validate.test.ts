import { describe, expect, it } from "vitest";
import { CaValidationError } from "../src/errors.js";
import type { CollateralArrangementSnapshot } from "../src/types.js";
import { validateCaSnapshot } from "../src/validate.js";

const validCa: CollateralArrangementSnapshot = {
  collateralBalance: { amount: 2, asset: "BTC" },
  requirement: { amount: 42_000, asset: "USDC" },
  ltvs: { initial: 0.5, maintenance: 0.65, liquidation: 0.8 },
  previousStatus: "GOOD_STANDING",
};

function expectInvalid(ca: CollateralArrangementSnapshot, messageFragment: string) {
  try {
    validateCaSnapshot(ca);
    expect.fail("expected validateCaSnapshot to throw");
  } catch (err) {
    expect(err).toBeInstanceOf(CaValidationError);
    expect((err as CaValidationError).message).toContain(messageFragment);
  }
}

describe("validateCaSnapshot", () => {
  it("accepts a well-formed snapshot", () => {
    expect(() => validateCaSnapshot(validCa)).not.toThrow();
  });

  it("rejects a missing collateralBalance / requirement", () => {
    expectInvalid({ ...validCa, collateralBalance: null as any }, "collateralBalance is required");
    expectInvalid({ ...validCa, requirement: undefined as any }, "requirement is required");
  });

  it("rejects non-finite or NaN amounts", () => {
    expectInvalid({ ...validCa, requirement: { amount: NaN, asset: "USDC" } }, "requirement.amount must be a finite number");
    expectInvalid({ ...validCa, requirement: { amount: Infinity, asset: "USDC" } }, "requirement.amount must be a finite number");
    expectInvalid(
      { ...validCa, collateralBalance: { amount: "2" as any, asset: "BTC" } },
      "collateralBalance.amount must be a finite number",
    );
  });

  it("rejects negative amounts", () => {
    expectInvalid({ ...validCa, requirement: { amount: -1, asset: "USDC" } }, "requirement.amount must be >= 0");
    expectInvalid({ ...validCa, collateralBalance: { amount: -1, asset: "BTC" } }, "collateralBalance.amount must be >= 0");
  });

  it("rejects a missing asset symbol", () => {
    expectInvalid({ ...validCa, requirement: { amount: 42_000, asset: "" } }, "requirement.asset is required");
  });

  it("rejects a missing ltvs object", () => {
    expectInvalid({ ...validCa, ltvs: null as any }, "ltvs is required");
  });

  it("rejects non-numeric / non-finite LTVs", () => {
    expectInvalid(
      { ...validCa, ltvs: { initial: "0.5" as any, maintenance: 0.65, liquidation: 0.8 } },
      "ltvs.initial must be a finite number",
    );
  });

  it("rejects negative LTVs", () => {
    expectInvalid(
      { ...validCa, ltvs: { initial: -0.1, maintenance: 0.65, liquidation: 0.8 } },
      "ltvs.initial must be >= 0",
    );
  });

  it("rejects LTVs out of order (initial <= maintenance <= liquidation)", () => {
    expectInvalid(
      { ...validCa, ltvs: { initial: 0.7, maintenance: 0.65, liquidation: 0.8 } },
      "initial <= maintenance <= liquidation",
    );
    expectInvalid(
      { ...validCa, ltvs: { initial: 0.5, maintenance: 0.9, liquidation: 0.8 } },
      "initial <= maintenance <= liquidation",
    );
  });

  it("allows equal LTVs (spec explicitly permits ties)", () => {
    expect(() =>
      validateCaSnapshot({ ...validCa, ltvs: { initial: 0.5, maintenance: 0.5, liquidation: 0.5 } }),
    ).not.toThrow();
  });

  it("rejects an unknown previousStatus", () => {
    expectInvalid({ ...validCa, previousStatus: "MARGIN_CALLED" as any }, "previousStatus must be one of");
  });

  it("fails fast on the first violation instead of collecting all of them", () => {
    // collateralBalance is checked before requirement/ltvs/previousStatus,
    // so only its violation is reported even though all four are invalid.
    expectInvalid(
      {
        collateralBalance: null as any,
        requirement: { amount: -1, asset: "" },
        ltvs: { initial: 0.9, maintenance: 0.5, liquidation: 0.8 },
        previousStatus: "BOGUS" as any,
      },
      "collateralBalance is required",
    );
  });
});
