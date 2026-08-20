import type { AssetSymbol } from "./types.js";

/**
 * Thrown when a CollateralArrangementSnapshot fails its invariants
 * (LTV ordering, non-negative/finite amounts, missing fields, unknown
 * previousStatus). Fails on the first violation found — reporting every
 * violation at once is a concern for whatever HTTP layer sits in front of
 * this library, not for this library itself.
 */
export class CaValidationError extends Error {
  constructor(message: string) {
    super(`Invalid CollateralArrangementSnapshot: ${message}`);
    this.name = "CaValidationError";
  }
}

/**
 * Thrown when the injected PriceProvider fails to convert the collateral
 * balance into the requirement's asset. Standardizes whatever error a
 * concrete PriceProvider implementation throws into one type callers can
 * reliably catch, regardless of which price source is wired up.
 */
export class PriceConversionError extends Error {
  readonly from: AssetSymbol;
  readonly to: AssetSymbol;

  constructor(from: AssetSymbol, to: AssetSymbol, cause: unknown) {
    super(
      `Failed to convert ${from} -> ${to}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
    this.name = "PriceConversionError";
    this.from = from;
    this.to = to;
  }
}
