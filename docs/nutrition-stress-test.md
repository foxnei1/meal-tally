# Meal Tally · Milestone 1C

[One-page summary](stress/stress-summary.pdf) · [Household results](stress/coverage.csv) · [450 menu trials](stress/weeks.csv) · [540 member results](stress/members.csv) · [Slowest searches](stress/slowest.csv)

**The 48 meals can form a strict week for 100 of 150 synthetic households.** Another five need explicit review. The library cannot meet the remaining 45 households' unchanged targets under fully shared meals, even with the approved tolerances. These are deliberately difficult test cases. They give no estimate of the percentage of real users who will succeed.

## What the planner should do first

Try a targeted swap when only one day fails. Keep the dinner the household chose if another meal can solve the problem. Show both portions and the change in purchases before anyone accepts. Keep the existing tolerances and each person's schedule intact.

For **pair P022**, A has an ordinary Saturday and B has a feast. Even the smallest portions in menu 1 total 2,135 kcal for A. Changing the weekend egg plate to orange pistachio muesli lets both keep the banana oat parfait and sirloin with chickpeas. The same Saturday menu then works for both. The regression test checks this exact swap.

| Saturday | Target | Planned | Difference | Cooked sirloin | Cooked rice |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 1,848 kcal | 1,850 kcal | +2 | 4 oz | 100 g |
| B | 2,924 kcal | 2,920 kcal | −4 | 9 oz | 350 g |

When a single swap cannot help, explain the limiting day. Consider smaller first meals and optional sides with measured servings for future catalog work. When the two portions cannot coexist, preview dinner-only sharing. This experiment kept all three slots shared and did not test a change in sharing mode.

## Coverage by household

Each row counts each household once, taking the best demonstrated result at that stage. A strict result meets both daily nutrient floors and the daily and weekly energy limits. A review result uses the second band in [§4.3 of the spec](../meal_tally_technical_specification.md). Review always requires explicit acceptance. Energy warnings are separate and remain visible even on strict fits.

| Menu choices tested | Strict | Review | Infeasible |
| --- | ---: | ---: | ---: |
| Best of the three preset weeks | 38 | 5 | 107 |
| Add one swap for weeks blocked on exactly one date | 59 | 11 | 80 |
| Allow new combinations from all 48 meals | 100 | 5 | 45 |
| ↳ 120 solo profiles | 83 | 4 | 33 |
| ↳ 30 pairs | 17 | 1 | 12 |

**Full-library check.** There are 15 first meals × 12 snacks × 21 dinners, or 3,780 daily combinations. For each household still missing a strict week, the [coverage search](../reference/python/stress_library.py) first rules out combinations whose smallest and largest servings cannot span every active diner's targets even with 50 kcal latitude. For remaining combinations it checks the attainable energy, protein and fiber together. Each person may choose different portions of the same recipes. A fast day contributes no servings for that person.

The search prefers different dinners and permits repeats. It keeps looking for a strict option on a date even after finding a review option. Seven strict days automatically satisfy the 105 kcal weekly limit. A review week must pass a separate weekly check for each person. Every new complete menu is solved and independently verified. A failed weekly combination alone would be recorded as unresolved. There were zero unresolved cases. The test does not rank taste, cost or prep effort, and it made no changes to the three saved menus.

### Why 45 households could not fit

The daily energy range across the entire catalog was **1,102–3,229 kcal** before nutrient checks. Those are properties of these meal grids, not dietary recommendations. Each household below has at least one date that is impossible under the approved review band. A household with several problems is counted once under the first proof found.

| Households | Decisive constraint |
| ---: | --- |
| 26 | Even the largest portions fall more than 50 kcal short on an eating day. |
| 15 | Even the smallest portions exceed the day's target by more than 50 kcal. |
| 3 | Neither portion is outside the overall range, but no shared trio of meals spans both targets that day. |
| 1 | In S082 only one combination reaches Sunday's energy window. Meeting the relaxed nutrient floors with that combination requires at least 1,172 kcal. The window ends at 1,108 kcal. |

For pair P010 on Saturday, A's target of 1,757 kcal allows at most 1,807 kcal. Among all combinations whose smallest portions fit under that ceiling, B can get at most 2,968 kcal. B needs at least 3,018 kcal to fall within the review band. Changing the shared selections alone cannot bridge that gap.

## Fixed-menu results

Each of the 150 households tried each of the three existing menus. These counts describe **weeks**, so a household can appear three times.

| Preset | Strict | Review | Infeasible | Total |
| --- | ---: | ---: | ---: | ---: |
| Original menu | 36 | 1 | 113 | 150 |
| Pasta and mezze | 23 | 12 | 115 | 150 |
| Bulgur and citrus | 29 | 8 | 113 | 150 |
| All weeks | 88 | 21 | 341 | 450 |
| ↳ Solo weeks | 69 | 12 | 279 | 360 |
| ↳ Pair weeks | 19 | 9 | 62 | 90 |

Of the 341 infeasible weeks, 250 were blocked on multiple dates. **91 were blocked on just one date**, including 67 on Saturday. All 45 same-slot replacements were checked on the affected day for each of those 91 weeks. A swap produced 39 strict weeks and 26 review weeks. The other 26 stayed infeasible. Saturday accounted for 28 strict and 14 review recoveries. Ties favor an earlier slot and then recipe ID. The recorded example is one workable replacement, not a preference ranking.

For the 540 individual member-weeks, there were 130 strict results, 27 review results and 383 failures. The 27 review results all exceeded the strict daily energy margin at least once. Eleven also missed a protein floor. None missed fiber. A successful member preview stays visible when the other member fails. In that case the household receives no shopping list or bags.

| First reason for each failed member-week | Count | What the engine proved |
| --- | ---: | --- |
| `MAX_ENERGY` | 221 | All portions at maximum were still too small. |
| `MIN_ENERGY` | 124 | All portions at minimum were already too large. |
| `MIN_ENERGY_WITH_FLOORS` | 38 | The energy range overlapped, but even the lightest combination meeting both relaxed floors exceeded the limit. |

All 540 allocations summed exactly to their integer budgets. The largest absolute difference between planned intake and budget across completed member-weeks was 82 kcal. Sixteen strict member-weeks still triggered a product warning. A numerical match does not establish that a goal is suitable.

## Test inputs and independent checks

The daily schedule regression pass enables 18:6 for all profiles in America/Chicago. It verifies the noon, 3 PM and 5:30 PM slots on every eating day, including refeed and feast days. A full fast gets no slots. In this December fixture the interval from the preceding window close to the next meal is 42 hours. Separate [schedule tests](../reference/python/tests/test_meal_schedule.py) cover disabling the switch, moving one person's window, and clock changes. The recorded performance sample predates the clock validation.

* The [case generator](../reference/python/stress_cases.py) uses synthetic adults, seed 101 and the week starting Sunday 2026-12-13. The 96 rate-based solo profiles cross four activity factors, four loss-rate inputs from 0.5 through 2 lb/week, both equations and three protein floors. Another 24 use manual averages from 1,500 through 2,500 kcal/day. Heights cover 60–78 inches and weights cover 115–320 lb. Fiber is fixed at 25 g. Protein inputs are 95, 110 or 126 g. These are test inputs only.
* Six pairs combine both biometric extremes. Twelve use different goal modes and twelve use different manual averages. Fast, refeed and feast settings vary independently by adult. Both bag modes are covered. Everyone uses the same three slots, no ingredient exclusions and the default dinner time. Other sharing modes and exclusions have separate unit tests.
* The [independent verifier](../reference/python/stress_audit.py) imports no solver code. It recomputes budgets, date allocation and warnings. It enumerates meal variants, combines their unrounded nutrients and checks achievable daily calories against both bands. A set of reachable weekly errors checks the review limit. Every fixed result, selected swap and newly assembled week must agree, including the successful side of a failed pair.
* The verifier recalculates each selected amount, grid, nutrient total, bag split, yield, rounded raw weight, package purchase, allocated share and surplus. Deliberately corrupted outputs must fail the tests. The tiny-catalog tests compare exact thirds, fixed items and competing levers against exhaustive search. Separate exhaustive tests rank all 2,187 combinations in each of 45 small weekly searches. No discrepancies were found.

## Performance and replay

On the recorded Windows run with Python 3.14.6, the slowest fixed trial was P008 on menu 3 at **320 ms**. The solver evaluated 253,470 daily portion combinations, tried 16 weekly transitions and kept at most two weekly totals at a time. All ten slowest trials were pairs. The remaining work is mostly daily portion enumeration. Timings use one call to the solver per trial and exclude auditing and alternate menus. Machine load affects timings.

The engine now checks exact endpoint bounds before enumerating a day. Nonnegative food contributions make the minimum and maximum conclusive. Across the matrix this ruled out 345 days immediately. For weekly combinations it first tries all daily ties for least protein shortfall, fiber shortfall and energy error. A solution in this subset attains the lower bound on all three priorities. If that subset misses the weekly limit the full search still runs. In P021 on menu 2 this reduced weekly transitions from 225,352 to 14 while preserving the review result.

From the repository root, run the following in PowerShell.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe reference\python\stress.py --measure
.\.venv\Scripts\python.exe docs\stress\build.py
```

The [full test](../reference/python/tests/test_nutrition_bounds.py) regenerates the three deterministic CSVs in a temporary folder and compares them with the checked-in results. For a quick unit pass use `-k "not full_matrix"`. Running [stress.py](../reference/python/stress.py) writes the CSVs to `docs/stress/` unless `--output` specifies another folder. Only `--measure` refreshes the ten machine timings. Inspect discrepancies before replacing baselines.

In the member ledger, targets and actuals run Sunday through Saturday. Weekly deltas are planned minus budget. Nutrient shortfalls are the largest daily deficits in milligrams. The coverage ledger includes a menu and its warnings only when the broader search demonstrated an improvement. For other households see the fixed-trial and member ledgers. A blank swap field means that trial did not enter the single-date experiment.
