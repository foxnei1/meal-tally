# Meal Tally · Golden examples

[One-page walkthrough](household-checks.pdf) · [Fixture manifest](../../reference/python/tests/fixtures/manifest.json) · [Calculation rules](../../meal_tally_technical_specification.md) · [Stress results](../nutrition-stress-test.md)

Each example gives the web pilot a fixed input and an exact result to reproduce. The 39 cases use fictional households. Their mix of successes and failures is deliberate.

## What changes when dinner changes?

In the [original week](../../reference/python/tests/fixtures/menu_1.json), A has a full Monday fast and B eats the selected sirloin dinner. Both have daily 18:6 enabled. A's Sunday window closes at 6 PM and Tuesday's first meal starts at noon, a 42-hour gap. Each variation below starts from the original week. A keeps 11,900 kcal and B keeps 15,400 kcal.

| Choice | Weekly bags | Raw chicken needed | Chicken to buy |
| --- | ---: | ---: | ---: |
| Both eat Wednesday salmon at 5:30 PM | 7 | 50½ oz | 52 oz |
| [B disables daily 18:6 and eats dinner at 8 PM](../../reference/python/tests/fixtures/late_dinner.json) | 13 | 50½ oz | 52 oz |
| [B chooses an independent menu and swaps Wednesday salmon for Greek chicken](../../reference/python/tests/fixtures/swap_independent.json) | 13 | 59 oz | 60 oz |
| [Both switch to Greek chicken on Wednesday](../../reference/python/tests/fixtures/swap_household.json) | 7 | 65½ oz | 68 oz |

The later dinners keep every ingredient portion intact. The independent swap preserves A's entire plan. The shared swap changes both Wednesday servings. A separate [dinner-only case](../../reference/python/tests/fixtures/swap_dinner_only.json) checks that B's own first meal and snack can coexist with the shared salmon dinner.

## What the cases cover

| Operation | Examples | What to check |
| --- | ---: | --- |
| `preview` | 8 | Four valid previews and four invalid inputs. Check budget allocation, warnings, feast ties, switches, time zones, weekday conflicts, an excessive feast, a nonpositive budget and a meal outside the window. |
| `solve` | 23 | 13 strict weeks, 3 requiring review, 6 infeasible and 1 interrupted. Includes all three library menus, both goal modes, both bagging modes, the §4.9 worked week, swaps, conflicts and two cases from the 1C stress matrix. |
| `calibrate` | 8 | Six estimates and two incomplete histories. Check loss, gain, stable weight, missing readings, confirmed zero, a missing fast confirmation, first-week exclusion and fallback to a previous complete window. |

### Examples worth checking by hand

* In the [worked week](../../reference/python/tests/fixtures/worked_shared.json), both diners receive 79 oz cooked in total. Six shared dinners require 15 oz raw apiece. B's solo Monday needs 9 oz. The total is 99 oz, rounded to a 100 oz purchase. [Individual bags](../../reference/python/tests/fixtures/worked_individual.json) need 102 oz and a 104 oz purchase.
* A [4½ oz Sunday cap](../../reference/python/tests/fixtures/cap_review.json) leaves A 25 kcal and 4 g of protein short. The plan needs explicit review. At [4 oz](../../reference/python/tests/fixtures/cap_impossible.json), the 102 g maximum falls below the allowed 104.5 g minimum. There is no shopping list.
* The [weekly limit](../../reference/python/tests/fixtures/weekly_limit.json) is 174 kcal for a 6,960 kcal budget. Six days at +25 and Tuesday at +24 just fit. [One more calorie](../../reference/python/tests/fixtures/weekly_drift.json) causes `WEEKLY_DRIFT` even though each day passes its own checks.
* The [low-budget regression](../../reference/python/tests/fixtures/low_average.json) checks 8,376 kcal with and without a long fast. Both members get `LOW_AVERAGE`. Only A gets `FAST_WITH_LOW_AVERAGE`. The [resolved warning case](../../reference/python/tests/fixtures/resolved_warnings.json) shows why the app must preserve warnings even on an optimal week.
* A [21-day history](../../reference/python/tests/fixtures/trend_loss.json) with 42,000 confirmed kcal and a weight change of −3 lb gives (42,000 + 10,500) / 21 = 2,500 kcal/day under §4.7. An unconfirmed fast is missing data. An explicit zero counts. This is an estimate with no automatic goal change.

## How to replay version 1 in TypeScript

1. Read `manifest.json`. Check `format_version`, resolve `catalog.path` relative to the manifest and verify the catalog version and SHA-256 after converting CRLF to LF. Use the same [catalog](../../reference/python/catalog.json) for both languages.
2. For each entry in `cases`, open `<id>.json` beside the manifest. Pass only its `input` to the indicated operation. For a solve, use the inline synthetic `input.catalog` when present. Otherwise use the canonical catalog. Keep synthetic ingredients out of the food library.
3. Compare the complete public result to `expected` using deep equality. Record the case ID and first field that differs. The [TypeScript parity tests](../../web/src/domain/nutrition/fixtures.test.ts) run directly from the committed JSON. Run `npm test -- fixtures.test.ts` from `web/` after [installing the dependencies](../../web/README.md).

**Numbers and ordering.** Whole values are safe JSON integers. Nonintegral outputs use reduced rational strings such as `"101/2"` or `"-1/7"`. Numeric input fields also accept decimal strings. Parse these fields as exact ratios. Use integer arithmetic through the specified rounding step. IDs, dates and clock strings stay strings. Files use sorted object keys and LF endings. Arrays retain order. Sunday is day 0. Slots 0, 1 and 2 are first meal, snack and dinner. Bag order follows day, ingredient, recipe, slot, local serving time and member ID for separate bags.

**Targets and plans.** A valid preview returns member plans. An invalid preview identifies the member and code. The parallel arrays `dates`, `targets`, `schedule.meal_times` and, for completed plans, `days` run Sunday through Saturday. Energy is in kcal, protein and fiber in mg, and implied loss in lb/week. Deltas are actual minus target or floor. A full fast has zero floors and empty meal arrays. Times use household wall time. Elapsed intervals use offset-aware instants, giving 41 and 43 hours across the two Chicago clock changes.

**Prep and shopping.** Ingredient quantities and shopping shares use the catalog unit. Bag `portions` are cooked oz per diner. Bag `raw` is the combined raw oz after rounding. `required` equals the sum of attributed shares, and `buy` equals `required` plus `surplus`. Unknown pack sizes use the required quantity. All bags carry `NO_VERIFIED_SCHEDULE` and have no timer. Preserve the fish notice flag.

**Failures.** An infeasible member has a reason with a day index or `null` for the whole week, plus a slot, ingredient or bound when applicable. Keep any successful partner preview. Return empty bags and groceries. In [the interruption case](../../reference/python/tests/fixtures/interrupted.json), inject cancellation before the indicated member and day. Return `search_incomplete` with no plans, bags or groceries. This case uses a deterministic checkpoint so processor speed cannot affect the outcome.

**Intake.** Use one adult's local dates. A confirmed `as_planned` entry stores the kcal copied from its named revision. The saved goal for each interval is keyed by its first date. The window ends at the fourth morning reading and excludes that day's intake. The missing lists describe the latest requested window, even if an earlier complete window is available. A `faster` or `slower` prompt requires three differences strictly greater than 0.5 lb/week in the same direction against one unchanged target and a window ending at the latest scheduled reading.

## Checking and updating the files

Run these from the repository root with the [local environment](../../README.md#run-locally). Both checks leave the fixtures untouched.

```powershell
.\.venv\Scripts\python.exe reference\python\golden.py --check
.\.venv\Scripts\python.exe -m pytest -q
```

[The generator](../../reference/python/golden.py) compares bytes and reports stale, missing and unexpected files. [Hand-derived expectations](../../reference/python/tests/test_golden.py) are kept outside the generator. [The independent audit](../../reference/python/tests/test_fixture_reconciliation.py) reads the saved JSON and recomputes menu sources, grids, nutrients, tolerances, bags and shopping shares. The full suite includes the 450-week stress matrix. [CI](../../.github/workflows/ci.yml) runs both checks on pushes and pull requests.

For an intentional change, document the rule, affected case IDs and old and new results. Update the [fictional inputs](../../reference/python/fixture_cases.py) or calculation and verify the new expectation independently. Bump the format version for incompatible contract changes. Regenerate the known files, review the diff and rerun both checks. The writer leaves unexpected files for manual review.

```powershell
.\.venv\Scripts\python.exe reference\python\golden.py --write
git diff -- reference/python/tests/fixtures
git status --short --untracked-files=all reference/python/tests/fixtures
.\.venv\Scripts\python.exe docs\fixtures\build.py
```

**Version 1 baseline.** The three existing menus, 1B profiles and two 1C households retain their prior results. New cases pin the cancellation response, missing-slot details, timing and tolerance boundaries, and 21-day estimates. Only fictional inputs belong in the examples.

**Catalog m1a.2.** Three serving descriptions changed and two snacks gained an optional smaller portion for personal meal limits. Uncapped portions, ingredients, yields, units and IDs are unchanged from m1a.1. Regeneration changed only the catalog version and digest in the manifest. None of the 39 case inputs or results changed. The [upgrade tests](../../web/src/data/catalogUpgrade.test.ts) cover local storage, cloud publication, offline history and backup checksums. Review compatibility again for each new digest before changing the [list of readable versions](../../web/src/domain/catalog/compatibility.ts).

For each supported catalog transition, update the comparison in `meal_private.save_house` with a new migration. Run the [adult edit tests](../../web/server/household.test.ts) for each readable predecessor against the current catalog. The [Worker tests](../../web/server/hosted/worker.test.ts) check that stale tabs cannot write old plans or unversioned grocery checks.
