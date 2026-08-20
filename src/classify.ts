import type { BaseStatus, CaLimits, Money } from "./types.js";

/**
 * Base classification (spec rules 1-4): where the requirement lands relative
 * to the three limits, independent of event type or previous status.
 *
 *   requirement <  initial              -> GOOD_STANDING
 *   initial     <= requirement < maint. -> NEAR_MARGIN
 *   maint.      <= requirement < liquid.-> MAINTENANCE_MARGIN_CALL
 *   liquid.     <= requirement          -> LIQUIDATION
 *
 * Ties resolve to the more severe status simply by using >= on the lower
 * bound of each band (spec precedence rule), so no separate tie-break step
 * is needed.
 */
export function classifyRequirement(
  requirement: Money,
  limits: CaLimits,
): BaseStatus {
  if (requirement.amount >= limits.liquidation.amount) return "LIQUIDATION";
  if (requirement.amount >= limits.maintenance.amount) return "MAINTENANCE_MARGIN_CALL";
  if (requirement.amount >= limits.initial.amount) return "NEAR_MARGIN";
  return "GOOD_STANDING";
}
