import type { AssetSymbol, PriceProvider } from "../src/types.js";

/** Fixed-rate price provider for tests: 1 unit of `from` = `rate` units of `to`. */
export function fixedPriceProvider(
  from: AssetSymbol,
  to: AssetSymbol,
  rate: number,
): PriceProvider {
  return {
    convert(amount, target) {
      if (amount.asset === target) return amount;
      if (amount.asset !== from || target !== to) {
        throw new Error(
          `fixedPriceProvider only knows ${from}->${to}, got ${amount.asset}->${target}`,
        );
      }
      return { amount: amount.amount * rate, asset: target };
    },
  };
}
