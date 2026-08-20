/**
 * Domain types for Collateral Health.
 *
 * Naming and structure deliberately mirror the sections of the spec
 * (ca_health_take_home.pdf) so each rule can be traced to the function
 * that implements it.
 */

export type AssetSymbol = string;

/** An amount denominated in a specific asset. Amounts from different assets are never comparable directly. */
export interface Money {
  readonly amount: number;
  readonly asset: AssetSymbol;
}

/** A loan-to-value ratio expressed as a decimal fraction (0.5, not 50). */
export type Ltv = number;

export interface CollateralLtvs {
  readonly initial: Ltv;
  readonly maintenance: Ltv;
  readonly liquidation: Ltv;
}
// Invariant (spec: "Initial ≤ Maintenance ≤ Liquidation"): validated at construction, not re-checked on every call.

/** Single source of truth for the five statuses — validate.ts derives its runtime check from this, instead of re-listing them. */
export const CA_STATUSES = [
  "GOOD_STANDING",
  "NEAR_MARGIN",
  "INITIAL_MARGIN_CALL",
  "MAINTENANCE_MARGIN_CALL",
  "LIQUIDATION",
] as const;

export type CaStatus = (typeof CA_STATUSES)[number];

/** Output of the base classification (spec rules 1-4). Note INITIAL_MARGIN_CALL is intentionally excluded:
 * the base ladder never produces it — it only enters via a link event or a carried-over previous status. */
export type BaseStatus = Exclude<CaStatus, "INITIAL_MARGIN_CALL">;

export type CaEventType = "LINK" | "RECOMPUTE";

/**
 * Converts a Money amount in `from` into the equivalent amount in `to`.
 * Mockable so callers (and tests) never depend on a live price feed.
 */
export interface PriceProvider {
  convert(amount: Money, to: AssetSymbol): Money;
}

export interface CollateralArrangementSnapshot {
  readonly collateralBalance: Money;
  readonly requirement: Money;
  readonly ltvs: CollateralLtvs;
  readonly previousStatus: CaStatus;
}

export interface CaLimits {
  readonly initial: Money;
  readonly maintenance: Money;
  readonly liquidation: Money;
}

export interface ComputeCaStatusInput {
  readonly ca: CollateralArrangementSnapshot;
  readonly event: CaEventType;
  readonly priceProvider: PriceProvider;
}

export interface ComputeCaStatusResult {
  readonly status: CaStatus;
  readonly previousStatus: CaStatus;
  readonly changed: boolean;
  readonly collateralValue: Money;
  readonly limits: CaLimits;
}
