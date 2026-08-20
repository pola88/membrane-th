import type { BaseStatus, CaEventType, CaLimits, CaStatus, Money } from "./types.js";

export function applyTransitionRules(
  raw: BaseStatus,
  previousStatus: CaStatus,
  event: CaEventType,
  requirement: Money,
  limits: CaLimits,
): CaStatus {
  if (event === "LINK") {
    if (previousStatus === "MAINTENANCE_MARGIN_CALL" || previousStatus === "LIQUIDATION") {
      return previousStatus;
    }
    return requirement.amount >= limits.initial.amount ? "INITIAL_MARGIN_CALL" : "GOOD_STANDING";
  }

  if (previousStatus === "INITIAL_MARGIN_CALL" && (raw === "MAINTENANCE_MARGIN_CALL" || raw === "LIQUIDATION")) {
    return "INITIAL_MARGIN_CALL";
  }

  return raw;
}
