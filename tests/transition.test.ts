import { describe, expect, it } from "vitest";
import { applyTransitionRules } from "../src/transition.js";
import type { BaseStatus, CaStatus } from "../src/types.js";

const limits = {
  initial: { amount: 30_000, asset: "USDC" },
  maintenance: { amount: 39_000, asset: "USDC" },
  liquidation: { amount: 48_000, asset: "USDC" },
};

const BELOW_INITIAL = { amount: 29_999, asset: "USDC" };
const AT_INITIAL = { amount: 30_000, asset: "USDC" }; // Near Margin band, at or above initial
const AT_MAINTENANCE = { amount: 39_000, asset: "USDC" };
const AT_LIQUIDATION = { amount: 48_000, asset: "USDC" };

describe("applyTransitionRules", () => {
  describe("rule 5 — LINK event", () => {
    const nonStickyPrevious: CaStatus[] = [
      "GOOD_STANDING",
      "NEAR_MARGIN",
      "INITIAL_MARGIN_CALL",
    ];

    for (const previousStatus of nonStickyPrevious) {
      it(`requirement below initial limit -> GOOD_STANDING (previous: ${previousStatus})`, () => {
        expect(
          applyTransitionRules("GOOD_STANDING", previousStatus, "LINK", BELOW_INITIAL, limits),
        ).toBe("GOOD_STANDING");
      });

      it(`requirement at initial limit -> INITIAL_MARGIN_CALL (previous: ${previousStatus})`, () => {
        expect(
          applyTransitionRules("NEAR_MARGIN", previousStatus, "LINK", AT_INITIAL, limits),
        ).toBe("INITIAL_MARGIN_CALL");
      });

      it(`requirement at/above liquidation limit still caps at INITIAL_MARGIN_CALL, not LIQUIDATION (previous: ${previousStatus})`, () => {
        expect(
          applyTransitionRules("LIQUIDATION", previousStatus, "LINK", AT_LIQUIDATION, limits),
        ).toBe("INITIAL_MARGIN_CALL");
      });
    }

    it("does not override a preexisting MAINTENANCE_MARGIN_CALL, even if requirement improved", () => {
      expect(
        applyTransitionRules("GOOD_STANDING", "MAINTENANCE_MARGIN_CALL", "LINK", BELOW_INITIAL, limits),
      ).toBe("MAINTENANCE_MARGIN_CALL");
    });

    it("does not override a preexisting LIQUIDATION, even if requirement improved", () => {
      expect(
        applyTransitionRules("GOOD_STANDING", "LIQUIDATION", "LINK", BELOW_INITIAL, limits),
      ).toBe("LIQUIDATION");
    });
  });

  describe("rule 6 — RECOMPUTE, previous INITIAL_MARGIN_CALL (sticky ceiling, assumption)", () => {
    it("raw GOOD_STANDING passes through", () => {
      expect(
        applyTransitionRules("GOOD_STANDING", "INITIAL_MARGIN_CALL", "RECOMPUTE", BELOW_INITIAL, limits),
      ).toBe("GOOD_STANDING");
    });

    it("raw NEAR_MARGIN passes through", () => {
      expect(
        applyTransitionRules("NEAR_MARGIN", "INITIAL_MARGIN_CALL", "RECOMPUTE", AT_INITIAL, limits),
      ).toBe("NEAR_MARGIN");
    });

    it("raw MAINTENANCE_MARGIN_CALL is clamped back to INITIAL_MARGIN_CALL", () => {
      expect(
        applyTransitionRules("MAINTENANCE_MARGIN_CALL", "INITIAL_MARGIN_CALL", "RECOMPUTE", AT_MAINTENANCE, limits),
      ).toBe("INITIAL_MARGIN_CALL");
    });

    it("raw LIQUIDATION is clamped back to INITIAL_MARGIN_CALL", () => {
      expect(
        applyTransitionRules("LIQUIDATION", "INITIAL_MARGIN_CALL", "RECOMPUTE", AT_LIQUIDATION, limits),
      ).toBe("INITIAL_MARGIN_CALL");
    });
  });

  describe("rule 7 — RECOMPUTE, previous MAINTENANCE_MARGIN_CALL or LIQUIDATION (sticky floor)", () => {
    const stickyPrevious: CaStatus[] = ["MAINTENANCE_MARGIN_CALL", "LIQUIDATION"];

    for (const previousStatus of stickyPrevious) {
      it(`raw GOOD_STANDING passes through only because requirement < initial limit (previous: ${previousStatus})`, () => {
        expect(
          applyTransitionRules("GOOD_STANDING", previousStatus, "RECOMPUTE", BELOW_INITIAL, limits),
        ).toBe("GOOD_STANDING");
      });

      it(`raw NEAR_MARGIN passes through, not blocked (previous: ${previousStatus})`, () => {
        expect(
          applyTransitionRules("NEAR_MARGIN", previousStatus, "RECOMPUTE", AT_INITIAL, limits),
        ).toBe("NEAR_MARGIN");
      });
      
      it("raw MAINTENANCE_MARGIN_CALL passes through when previous is LIQUIDATION (downgrade one step, not blocked — assumption #2)", () => {
        expect(
          applyTransitionRules("MAINTENANCE_MARGIN_CALL", "LIQUIDATION", "RECOMPUTE", AT_MAINTENANCE, limits),
        ).toBe("MAINTENANCE_MARGIN_CALL");
      });
    }
  });

  describe("rule 8 — MAINTENANCE_MARGIN_CALL can be promoted to LIQUIDATION", () => {
    it("raw LIQUIDATION with previous MAINTENANCE_MARGIN_CALL -> LIQUIDATION", () => {
      expect(
        applyTransitionRules("LIQUIDATION", "MAINTENANCE_MARGIN_CALL", "RECOMPUTE", AT_LIQUIDATION, limits),
      ).toBe("LIQUIDATION");
    });
  });

  describe("RECOMPUTE, previous GOOD_STANDING or NEAR_MARGIN — unrestricted", () => {
    const unrestrictedPrevious: CaStatus[] = ["GOOD_STANDING", "NEAR_MARGIN"];
    const allRaw: BaseStatus[] = [
      "GOOD_STANDING",
      "NEAR_MARGIN",
      "MAINTENANCE_MARGIN_CALL",
      "LIQUIDATION",
    ];

    for (const previousStatus of unrestrictedPrevious) {
      for (const raw of allRaw) {
        it(`raw ${raw} passes through unchanged (previous: ${previousStatus})`, () => {
          expect(
            applyTransitionRules(raw, previousStatus, "RECOMPUTE", AT_INITIAL, limits),
          ).toBe(raw);
        });
      }
    }
  });
});
