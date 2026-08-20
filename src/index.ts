import { classifyRequirement } from "./classify.js";
import { PriceConversionError } from "./errors.js";
import { computeLimits } from "./limits.js";
import { applyTransitionRules } from "./transition.js";
import type { ComputeCaStatusInput, ComputeCaStatusResult } from "./types.js";
import { moneyProblem, validateCaSnapshot } from "./validate.js";

export * from "./types.js";
export * from "./errors.js";

/**
 * Computes the status of a Collateral Arrangement in response to an event.
 * Pure function: no I/O, no persistence. Callers (HTTP controllers,
 * background jobs) own fetching the CA snapshot and the price, and
 * persisting the result.
 *
 * @throws {CaValidationError} if the CA snapshot fails its invariants.
 * @throws {PriceConversionError} if priceProvider cannot price the pair, or
 *   returns a Money that isn't a valid, finite, non-negative amount in the
 *   requested asset.
 */
export function computeCaStatus(
  input: ComputeCaStatusInput,
): ComputeCaStatusResult {
  const { ca, event, priceProvider } = input;

  validateCaSnapshot(ca);

  let collateralValue;
  try {
    collateralValue = priceProvider.convert(ca.collateralBalance, ca.requirement.asset);
    const problem = moneyProblem("priceProvider.convert() result", collateralValue, ca.requirement.asset);
    if (problem) throw new Error(problem);
  } catch (cause) {
    throw new PriceConversionError(ca.collateralBalance.asset, ca.requirement.asset, cause);
  }

  const limits = computeLimits(collateralValue, ca.ltvs);
  const raw = classifyRequirement(ca.requirement, limits);
  const status = applyTransitionRules(raw, ca.previousStatus, event, ca.requirement, limits);

  return {
    status,
    previousStatus: ca.previousStatus,
    changed: status !== ca.previousStatus,
    collateralValue,
    limits,
  };
}
