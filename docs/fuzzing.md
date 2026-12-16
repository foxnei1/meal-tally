# Targeted testing for Meal Tally

Use Node 24. Run `npm ci` from `web/` on a fresh checkout. These commands also run from `web/`.

```powershell
npm run fuzz -- --list
npm run fuzz -- portions weekly --seed 20261215 --runs 10000
npm run fuzz
```

The [runner](../web/scripts/fuzz.mjs) exercises the application's TypeScript modules with generated, fictional inputs. The SQL targets run the same [local migrations](../web/server/householdFixture.ts) as the integration tests in a fresh in-memory PGlite database. No account, server, household export, environment file or retailer connection is required.

## Choose a target

| Name | What the test checks | Cases in 4D |
| --- | --- | ---: |
| [allocation](../web/src/fuzz/nutrition.ts) | Whole-calorie totals for four goal modes, rounding, offsets and conflicting fast, feast or refeed days | 100,000 |
| [portions](../web/src/fuzz/nutrition.ts) | Both sets of reachable daily totals against all 64 combinations of three adjustable ingredients. Includes nutrient floors, caps, breakfast, seconds and tolerance boundaries | 100,000 |
| [weekly](../web/src/fuzz/nutrition.ts) | Weekly drift, tie breaking and feasibility against direct enumeration of up to 128 combinations of daily totals | 100,000 |
| [recipes](../web/src/fuzz/records.ts) | Recipe text, structured imports, fractions, unit conversion, approvals, editions and scores | 100,000 |
| [progress](../web/src/fuzz/records.ts) | Four weights, 21 intake entries, signed goals, missing data and the estimate calculation | 100,000 |
| [groceries](../web/src/fuzz/planner.ts) | Family shares, raw bag rounding, package multiples and surplus for shared or separate prep | 1,000 |
| [menus](../web/src/fuzz/planner.ts) | Regenerate one week with different schedules, ratings, limits, sharing and exclusions. Check totals, retained swaps, isolation from other weeks and JSON reload | 100 |
| [backups](../web/src/fuzz/database.ts) | Publish, export and restore for an unlinked owner. Check archive count, weight, confirmed intake and the referenced revision | 100 |
| [weeklyMenus](../web/src/fuzz/planner.ts) | Compare weekly repair with all combinations in a two-dinner catalog | 100 |
| [linked and draft](../web/src/fuzz/database.ts) | Restore with an owner link or recover an edit with a separate archive | 100 each |
| [restore](../web/src/fuzz/audit.ts) | Reassign profile IDs and compare food quantities | 100 |
| [history, clock, weightWarning, skipWeek, sizes and directions](../web/src/fuzz/audit.ts) | Mutate saved weeks and test clock changes, warning inputs, progress dates, package labels and decimal steps | 1,000 each |

All **507,600** generated cases passed with seed `20261216`. The [4D report](stabilization.md) describes the separate browser checks.

```powershell
npm run fuzz -- allocation portions weekly recipes progress --seed 20261216 --runs 100000
npm run fuzz -- groceries history clock weightWarning skipWeek sizes directions --seed 20261216 --runs 1000
npm run fuzz -- weeklyMenus menus backups linked draft restore --seed 20261216 --runs 100
```

Omit the seed for a new run. The count applies to **each** target. Without names, the runner uses all 18 targets with the individual counts shown by `--list`. The [Vitest smoke tests](../web/src/fuzz/targets.test.ts) run a smaller fixed sample of all 18 during `npm run check`.

## Replay the original review cases

The [milestone review](milestone-review.md) explains the nine original failures. They are now passing regression tests. To rerun only those areas, use the original seed.

```powershell
npm run fuzz -- linked draft restore history clock weightWarning skipWeek sizes directions --seed 20261215 --runs 50
```

On failure, fast-check tries smaller inputs and prints a reduced example. The runner continues with the other named targets. Copy the printed replay command to run the same example. For instance, the following checks the household that previously produced a half-ounce grocery difference.

```powershell
npm run fuzz -- restore --seed=20261215 --runs 50 --path 1:2:2
```

| Target | Original failure at seed 20261215 | Replay path |
| --- | --- | --- |
| `linked` | An owner linked to A receives `linked` when restoring the same household | `0:0:0:0` |
| `draft` | Restoring a weight-only conflict draft reduces the archive from one week to zero | `0:0:0:0` |
| `restore` | A three-quarter family serving and a 13:00 second window change steak from 53.5 to 54 oz when two IDs switch order | `1:2:2` |
| `history` | A reversed fish flag for the first steak bag passes validation | `0:0:0` |
| `clock` | The repeated 01:00 breakfast on November 1 in Chicago is accepted with 18/6 off | `4:0` |
| `weightWarning` | Known maintenance and a supplied weight omit the §4.1 warning | `0:0` |
| `skipWeek` | A reading one day early substitutes for the first of five weekly dates | `0:0` |
| `sizes` | The label `8 oz (57 g)` yields an automatic suggestion | `0:0` |
| `directions` | A leading `1.1 hours` becomes `1 hours` | `0:0:0:0` |

Use a single target and the same seed, lockfile and generator when replaying a path. Pass negative seeds with `--seed=-123`. A path is specific to how inputs were generated and reduced. Keep the reduced example alongside the failing assertion when changing a generator.

## Add coverage

1. Put the generator and the expected rule in the appropriate [fuzz module](../web/src/fuzz). Prefer an independent calculation or a property such as invariance under renaming.
2. Add a name, description and default count to [the registry](../web/src/fuzz/targets.ts). Add passing properties to `targets` to include them in the smoke tests.
3. After a fix, rerun the reduced input, then run the whole target with several seeds. Keep a focused regression test for the original example.

The database probes model the documents used by sync and restore, including the archive merge. They bypass the browser and call the local database functions. The ID probe deterministically exchanges two IDs so random bytes never decide the result. The menu tests validate generated results and reported conflicts. They cannot prove that the planner always finds a feasible menu. Browser rollover, printed labels, connectivity and physical devices need separate checks.
