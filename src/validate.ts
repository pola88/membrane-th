import { CaValidationError } from "./errors.js";
import { CA_STATUSES } from "./types.js";
import type { AssetSymbol, CaStatus, CollateralArrangementSnapshot, Money } from "./types.js";

const VALID_STATUSES: ReadonlySet<CaStatus> = new Set(CA_STATUSES);

/**
 * Runtime validation of a CollateralArrangementSnapshot. TypeScript's types
 * only hold at compile time — this library's consumers are HTTP controllers
 * and background jobs deserializing external input, so a bad payload can
 * reach here as `any` regardless of the declared type. Fails fast on the
 * first violation, rather than silently producing a nonsense status.
 */
export function validateCaSnapshot(ca: CollateralArrangementSnapshot): void {
  const collateralBalanceProblem = moneyProblem("collateralBalance", ca?.collateralBalance);
  if (collateralBalanceProblem) fail(collateralBalanceProblem);
  const requirementProblem = moneyProblem("requirement", ca?.requirement);
  if (requirementProblem) fail(requirementProblem);

  const ltvs = ca?.ltvs;
  if (ltvs == null) fail("ltvs is required");
  validateLtv("initial", ltvs.initial);
  validateLtv("maintenance", ltvs.maintenance);
  validateLtv("liquidation", ltvs.liquidation);
  if (!(ltvs.initial <= ltvs.maintenance && ltvs.maintenance <= ltvs.liquidation)) {
    fail(
      `ltvs must satisfy initial <= maintenance <= liquidation, got initial=${ltvs.initial}, maintenance=${ltvs.maintenance}, liquidation=${ltvs.liquidation}`,
    );
  }

  if (!VALID_STATUSES.has(ca?.previousStatus as CaStatus)) {
    fail(`previousStatus must be one of ${CA_STATUSES.join(", ")}, got ${JSON.stringify(ca?.previousStatus)}`);
  }
}

/**
 * Checks whether `m` is a structurally valid Money (finite, non-negative
 * amount; non-empty asset; optionally a specific expected asset). Returns a
 * description of the first problem found, or null if valid — doesn't throw,
 * so callers can decide what error type fits their context (e.g. index.ts
 * uses this same check on a PriceProvider's return value, but wraps a
 * problem in PriceConversionError instead of CaValidationError).
 */
export function moneyProblem(
  label: string,
  m: Money | null | undefined,
  expectedAsset?: AssetSymbol,
): string | null {
  if (m == null) return `${label} is required`;
  if (typeof m.amount !== "number" || !Number.isFinite(m.amount)) {
    return `${label}.amount must be a finite number, got ${JSON.stringify(m.amount)}`;
  }
  if (m.amount < 0) return `${label}.amount must be >= 0, got ${m.amount}`;
  if (!m.asset) return `${label}.asset is required`;
  if (expectedAsset !== undefined && m.asset !== expectedAsset) {
    return `${label}.asset must be "${expectedAsset}", got "${m.asset}"`;
  }
  return null;
}

function validateLtv(key: string, value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`ltvs.${key} must be a finite number, got ${JSON.stringify(value)}`);
  }
  if (value < 0) fail(`ltvs.${key} must be >= 0, got ${value}`);
}

function fail(message: string): never {
  throw new CaValidationError(message);
}
