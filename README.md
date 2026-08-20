# Collateral Health

Pure TypeScript library that computes the status of a Collateral Arrangement
(CA) in response to a link or recompute event. No persistence, no HTTP, no
UI — a single function (`computeCaStatus`) meant to be called from HTTP
controllers or background jobs that own the I/O.

## Public API

```ts
import { computeCaStatus } from "./src/index.js";

const result = computeCaStatus({
  ca: {
    collateralBalance: { amount: 2, asset: "BTC" },
    requirement: { amount: 42_000, asset: "USDC" },
    ltvs: { initial: 0.5, maintenance: 0.65, liquidation: 0.8 },
    previousStatus: "GOOD_STANDING",
  },
  event: "RECOMPUTE", // or "LINK"
  priceProvider: myPriceProvider, // converts collateral -> requirement's asset
});

// result.status, result.changed, result.limits, result.collateralValue
```

`computeCaStatus` throws `CaValidationError` if the CA snapshot fails its
invariants, and `PriceConversionError` if `priceProvider` can't price the
pair. Both are exported.

## Code structure

The implementation is split to mirror the spec's own structure, so each
function maps onto a specific section of the rules:

- [`limits.ts`](src/limits.ts) — `limit = collateral value × LTV`.
- [`classify.ts`](src/classify.ts) — base rules 1-4: where the requirement
  lands relative to the three limits. Never produces `INITIAL_MARGIN_CALL`
  (see design decisions below).
- [`transition.ts`](src/transition.ts) — rules 5-8: how the event type and
  previous status modify the base classification.
- [`validate.ts`](src/validate.ts) — runtime invariant checks.
- [`index.ts`](src/index.ts) — wires the above into the public
  `computeCaStatus` entry point.

## Assumptions

The spec is close to a real domain and — as the brief warns — has a couple
of places where literal wording and likely intent diverge. These are the
places I had to make a call, and why.

### 1. Rule 6 ("Initial Margin Call cannot be promoted to Maintenance/Liquidation") is a sticky ceiling on ordinary recomputes

Rule 6 is stated unqualified by event type, unlike rule 5 which explicitly
says "on a link event." Rule 7 (Maintenance/Liquidation don't return to Good
Standing) is written the same unqualified way, and by construction can only
ever matter on non-link recomputes — a link event never touches an existing
Maintenance/Liquidation status at all (rule 5's own override-protection
clause). By that same structural reading, rule 6 only has independent
meaning on **non-link recomputes where the previous status is
`INITIAL_MARGIN_CALL`**.

Implemented behavior: on such a recompute, if the base classification would
say `MAINTENANCE_MARGIN_CALL` or `LIQUIDATION`, the result is clamped back
to `INITIAL_MARGIN_CALL`. `GOOD_STANDING` and `NEAR_MARGIN` pass through
unclamped, so the CA can still de-escalate normally.

**Consequence worth flagging explicitly**: under this reading, a CA in
`INITIAL_MARGIN_CALL` that keeps deteriorating has no path straight to
`MAINTENANCE_MARGIN_CALL`/`LIQUIDATION` — it first has to fall back to
`GOOD_STANDING` or `NEAR_MARGIN` and re-escalate from there. That's an
unusual property for a risk system (normally you'd want a badly-deteriorating
loan to escalate immediately, not wait for a full cycle down and back up).
It's very possibly not the intended business rule, but it's what the literal
text says. See [`transition.test.ts`](tests/transition.test.ts) (rule 6
block) and the end-to-end lifecycle test in [`index.test.ts`](tests/index.test.ts)
for the exact behavior this produces.

**Rejected alternative**: rule 6 only restates rule 5 (i.e. only applies to
link events) and ordinary recomputes escalate unrestricted straight from
Initial to Maintenance/Liquidation. This is the more "operationally sensible"
reading, but requires reading an event-type qualifier into a sentence that
doesn't have one, so I didn't default to it.

### 2. Downgrades out of Maintenance/Liquidation aren't restricted beyond rule 7

Rule 7 only blocks a direct return to `GOOD_STANDING` unless the requirement
is below the initial limit. It says nothing about whether a `LIQUIDATION` CA
can drop straight to `MAINTENANCE_MARGIN_CALL` (skipping nothing, since
there's no intermediate state between them) or straight to `NEAR_MARGIN` in
one big recompute (e.g. a large collateral top-up). I let the base
classification decide in both cases — the "don't return to Good Standing
early" guarantee falls out for free, since the base ladder never produces
`GOOD_STANDING` unless `requirement < initial limit` in the first place.

### 3. LTVs aren't bounded above 100%

The spec only states `Initial ≤ Maintenance ≤ Liquidation` and gives no
upper bound. I validate ordering and non-negativity but don't reject an LTV
over 1.0, since capping it would be inventing a business rule the spec never
states.

## Design decisions

- **`Money` carries its asset.** A bare `number` can't tell you if you're
  comparing BTC to USDC by accident. Every amount in the public API is
  `{ amount, asset }`, and mixing assets without going through
  `PriceProvider.convert` isn't possible without deliberately discarding
  that information.

- **`PriceProvider` is injected, not fetched internally.** Keeps the library
  pure (no network calls) and trivially mockable in tests and in whatever
  system embeds this. `computeCaStatus` calls `convert` exactly once, on the
  collateral balance, converting it into the requirement's asset.

- **Validation is a separate pass, not scattered checks — and fails fast.**
  `validateCaSnapshot` runs once at the top of `computeCaStatus` and throws
  `CaValidationError` on the first invalid field. This library sits right
  behind an HTTP boundary — callers deserialize external JSON into a
  `CollateralArrangementSnapshot`, and TypeScript's types don't survive that
  trip; a malformed payload reaches this code as `any` in practice, so the
  runtime checks are load-bearing, not just defensive dead code. Collecting
  every violation at once (for a rich 422 response body, say) would be the
  HTTP layer's job, not this library's — it's out of scope here, and doing
  it anyway added real complexity (an error accumulator threaded through
  every check, duplicated type-guards) for a feature nobody asked for.

- **Errors from the price provider are wrapped, not re-thrown as-is —
  whether it throws or just returns garbage.** `PriceConversionError`
  standardizes whatever a concrete `PriceProvider` throws into one type,
  carrying `from`/`to` and the original error as `cause`. Without this, a
  caller can't reliably distinguish "the price feed failed" from "this
  library's own bug" across different `PriceProvider` implementations,
  since each one might throw something different. `computeCaStatus` also
  checks the *result* of `convert()` (finite, non-negative amount, in the
  requested asset) before using it — a `PriceProvider` is external,
  injected code, so a bug in one that returns `NaN` or the wrong asset
  instead of throwing should still fail loudly instead of silently
  producing a nonsense status.

- **`classify.ts` / `transition.ts` split mirrors the spec 1:1.** Base rules
  (1-4) and event/previous-status rules (5-8) are genuinely two different
  concerns in the spec itself, so keeping them as separate, independently
  tested functions makes it possible to point at exactly which rule a test
  is asserting, and to reason about rules 5-8 without re-deriving the base
  math each time.

- **`INITIAL_MARGIN_CALL` is excluded from the base classification's return
  type.** The base rules (1-4) only ever produce `GOOD_STANDING`,
  `NEAR_MARGIN`, `MAINTENANCE_MARGIN_CALL`, or `LIQUIDATION` —
  `INITIAL_MARGIN_CALL` only enters the picture via a link event (rule 5) or
  by being carried over as the previous status. `BaseStatus =
  Exclude<CaStatus, "INITIAL_MARGIN_CALL">` is the return type of
  `classifyRequirement`, so it's a compile error to accidentally treat a raw
  classification as if it could be an Initial Margin Call.

## Left out / would do with more time

- **Decimal-safe money.** Would swap `Money.amount`'s plain `number` for a
  fixed-point representation (e.g. `decimal.js`, or integer minor-units) to
  eliminate float-rounding risk at limit boundaries.
- **Cross-asset LTV/limit sanity checks against real market data** (e.g.
  flagging an LTV that's economically nonsensical for a given asset pair) —
  out of scope; this library only encodes the stated transition rules, not
  risk-parameter policy.
- **An explicit `CaStatus` state-machine diagram/table** generated from the
  rules, to make the five-state transition surface easier to audit visually
  than reading `transition.ts`.
- **Property-based tests** (e.g. fast-check) fuzzing requirement/limit
  combinations against the classification rules, on top of the current
  example-based tests, to get more confidence on the boundary arithmetic.

## Running

```sh
npm install
npm test         # vitest run
npm run typecheck
```
