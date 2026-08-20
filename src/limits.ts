import type { CaLimits, CollateralLtvs, Money } from "./types.js";

/**
 * Derives the three monetary limits from collateral value and LTVs.
 * Spec: `limit = collateral value × LTV`.
 */
export function computeLimits(
  collateralValue: Money,
  ltvs: CollateralLtvs,
): CaLimits {
  return {
    initial: { amount: collateralValue.amount * ltvs.initial, asset: collateralValue.asset },
    maintenance: { amount: collateralValue.amount * ltvs.maintenance, asset: collateralValue.asset },
    liquidation: { amount: collateralValue.amount * ltvs.liquidation, asset: collateralValue.asset },
  };
}
