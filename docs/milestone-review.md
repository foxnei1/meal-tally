# Meal Tally review before Android

Five reviewers each took one milestone from [the roadmap](../meal_tally_technical_specification.md#9-implementation-roadmap) at [8d5de7c](https://github.com/foxnei1/meal-tally/commit/8d5de7cb3769c1b843ca691fb7a2f095e54ebf66). They used the example catalog, synthetic households and local databases. This review covers software behavior against the project specification. It does not validate nutrition advice, food handling or a live deployment.

**Follow-up.** The [4D stabilization report](stabilization.md) records the local fixes. The [4E pilot results](web-pilot/hosting.md#4e-pilot-results) cover testing on two Android phones and a desktop. The tables below describe the original findings at `8d5de7c`.

**Earlier releases.** Use **Backups → Download backup** for a full copy. A file from **Download my draft** after a sync conflict can include the current plan and omit older weeks. Keep that draft for reference. Restoring it over a household can erase saved weeks.

## Recommended order

1. **Protect saved data.** Separate draft recovery from full replacement, support reviewed profile links during restore, validate archived bags and make prep independent of generated IDs.
2. **Keep the planner accessible.** Check local times before publishing and make the cookbook available during recovery. Verify rollover on both sides of Sunday.
3. **Correct misleading results.** Reconcile the weight warning, fixed breakfast estimate and progress window with the spec. Preserve decimals during import and separate prep ingredients.
4. **Repeat the device walkthrough.** Try simultaneous edits, interrupted saves, offline rollover and a full restore on a disposable household. Then start the Android shell.

P1 indicates a recommended fix before Android. P2 covers incorrect results or interrupted workflows with a narrower trigger. P3 covers less frequent cases. Names in the probe columns can be run with the [targeted fuzzer](fuzzing.md).

## Milestone 0 · One week for two

The six sample PDF pages and four CSV ledgers reproduced in memory. All 20 proof checks passed.

| Priority | Reproduction and impact | Suggested change |
| --- | --- | --- |
| P1 in the Python tool | [Exclusions](../reference/python/meal_engine.py#L97) accept the string `"fish"` as four letters. The sample still serves B 8 oz of salmon on Wednesday. The array `["fish"]` blocks it. An unknown tag such as `"fish "` also passes silently. The browser already validates the input type. | Validate the container and each tag before solving. Cover strings, trailing spaces and unknown tags. |
| P2 | The [first PDF page](../reference/python/print_week.py#L144) describes grains as cooked. [Page 3](../reference/python/print_week.py#L205) and the [shopping ledger](milestone-0/shopping.csv#L17) count dry oats. | Use the catalog's preparation state for each ingredient in the print summary. |

The [two-person walkthrough](../README.md#milestone-0--one-week-for-two) still calls for a real week, solo dinner, swap and purchase reconciliation. Private notes were outside this review.

## Milestone 1 · Reference engine and catalog

All 39 versioned fixtures and the catalog matched. The complete Python suite passed 185 tests including the stress cases.

| Priority | Reproduction and impact | Suggested change | Probe |
| --- | --- | --- | --- |
| P1 | With [18/6 disabled](../web/src/domain/nutrition/schedule.ts#L46), Chicago accepts breakfast at 02:30 on March 8 or 01:30 on November 1, 2026. After a Saturday fast the [cross-week display](../web/src/app/calendar.ts#L219) can throw on the next Sunday's invalid clock time, including on reload. | Validate every displayed meal in the selected time zone before saving. Return a field error for a skipped or repeated time. Test both adjacent weeks. | `clock` |
| P1 | [Entered maintenance](../web/src/app/household.ts#L237) validates the supplied weight and drops it. [Warning logic](../web/src/domain/nutrition/tdee.ts#L85) skips the weight check. With 120 lb, 2,450 maintenance and 1,700 average, the calculated 1.5 lb/week exceeds the §4.1 threshold of 1.2 lb/week, but the app shows no flag. | Carry the supplied weight through in the chosen units. Evaluate the weight-based rule independently of equation-specific flags. | `weightWarning` |
| P2 | [Python](../reference/python/energy.py#L164) checks the implied-loss rule only at the target stage. [TypeScript](../web/src/domain/nutrition/tdee.ts#L107) also checks the resolved portions. In the shared fixture, a 150 lb, 35-year-old male profile at 171.25 cm, activity 1.55 and average 1,701 resolves to 11,900 against 11,907 and only the web engine flags the crossing. | Add the boundary fixture. Document v1 parity separately from later web features such as optional refeed, breakfast, gain and adjustments. | |

## Milestone 2 · Web, shopping, prep and backup

| Priority | Reproduction and impact | Suggested change | Probe |
| --- | --- | --- | --- |
| P1 | [Restore assigns fresh IDs](../web/src/domain/backups/backup.ts#L115). [Sorted profiles](../web/src/domain/nutrition/schedule.ts#L90) decide [which dinner the family joins](../web/src/domain/nutrition/grocery.ts#L69) when the lead fasts. For the June 16 sample with two other dinner times and a three-quarter family serving, steak changes from 53.5 to 54 oz. An existing grocery check can block restore. | Select a stable participating dinner, for example the earliest shared time. Permute IDs and assert identical bag totals and checks. | `restore` |
| P1 | [Saved weeks](../web/src/data/history.ts#L78) accept inconsistent bag flags, raw quantities and purchase values. Changing the salmon bag's fish flag to false, raw weight from 17.5 to zero or purchase to zero can survive an export and preview. The [prep sheet](../web/src/features/kitchen/PrepSheet.tsx#L37) trusts this data. | Validate frozen portions against their catalog and edition. Derive flags from ingredients and reconcile raw and purchased amounts. A checksum alone cannot establish internal consistency. | `history` |
| P2 | A custom Greek dinner with salmon and a half family serving has 19 oz chicken and 3.5 oz salmon. [BatchTable](../web/src/features/planner/BatchTable.tsx#L120) displays 22.5 oz chicken. A [family-only snack](../web/src/app/kitchen.ts#L218) can be labeled dinner. | Group prep by ingredient and preserve the source slot. | |
| P2 | A June 14 week with a 09:00 window followed by a Sunday fast on June 21 displays 45 hours on June 20 and 42 after rollover. [plannedGap](../web/src/app/calendar.ts#L226) loses the previous week at the edge of the view. | Resolve the neighboring schedule from its date, even outside the visible weeks. | |
| P2 | A label of `32 oz (227 g)` [suggests the first mass](../web/src/app/pricing.ts#L245). For 4,100 g of yogurt the two interpretations produce 5 versus 19 packages. [Manual purchases](../web/src/app/kitchen.ts#L40) can also stay checked after a product replacement of the same size. | Request confirmation for contradictory masses. Include manual product identity when reconciling checks. | `sizes` |

Repeat plan → swap → print → reload → restore together. Compare the measured plates, family bowl, bag labels and shopping checks on the same week.

## Milestone 3 · Sync, access, offline and progress

| Priority | Reproduction and impact | Suggested change | Probe |
| --- | --- | --- | --- |
| P1 | [Draft download](../web/src/features/sync/HouseholdSync.tsx#L358) exports the pending document with only [newly published weeks](../web/src/app/App.tsx#L171). A weight-only correction can yield zero archived weeks with an intake entry still pointing to revision 1. A full [database restore](../supabase/migrations/20261214060350_weekly_recipe_versions.sql#L34) replaces the archive with that empty list. | Give partial drafts a distinct format and a merge path, or fetch the complete archive for the correct revision. Prevent an incomplete draft from replacing household history. Verify the intake link afterward. | `draft` |
| P1 | After an owner links profile A, their own export passes [preview](../web/src/domain/backups/backup.ts#L191) with new IDs. [The database](../supabase/migrations/20261214004517_household_invitations.sql#L196) rejects the write with `linked`. | Show the owner how current links and pending invites map to imported profiles before restore. Preserve verified bindings atomically. Never infer identity from a display name. | `linked` |
| P2 | An invited adult removing an unlinked profile with a journal changes both settings and journals. [The write is denied](../supabase/migrations/20261214004517_household_invitations.sql#L186), and [the client](../web/src/features/sync/HouseholdSync.tsx#L188) clears the draft and offline copy despite ongoing membership. | Distinguish a rejected edit from revoked membership. Keep the prior plan and recoverable edits for a verified member. | |
| P2 | At 23:59 Chicago on October 17 with a 01:30 window, advancing two minutes offline brings November 1 into view. [Recalculation](../web/src/features/sync/HouseholdSync.tsx#L123) can hide the valid saved copy. | Display the confirmed offline snapshots and their saved dates when disconnected. | |
| P2 | With the first week excluded, readings on November 16, 24 and December 1, 8, 15 pass [the elapsed-day check](../web/src/app/progress.ts#L117). November 17 is missing, yet the example still offers an adjustment. | Check all five weekly dates specified in §4.7 and explain which date is missing. | `skipWeek` |
| P3 | [Clear all](../web/src/features/kitchen/GroceryList.tsx#L140) with just one item becomes a [single check](../web/src/data/cloudRepository.ts#L109). A concurrent second check survives silently, whereas clearing two items reports a conflict. | Send the user's operation explicitly and require the current revision for any bulk clear. | |

The [earlier pilot](web-pilot/hosting.md#milestone-3a-implementation) covered concurrent edits in two browser sessions and simulated invitation delivery. The user confirmed a desktop-to-mobile swap. The [4E pilot](web-pilot/hosting.md#4e-pilot-results) subsequently passed the two-phone check with live email.

## Milestone 4 · Recipes, ratings and generation

| Priority | Reproduction and impact | Suggested change | Probe |
| --- | --- | --- | --- |
| P1 | [Recovery](../web/src/app/App.tsx#L189) renders outside the cookbook provider. In the December 14 sample, exclude mushrooms for a family member, pin Greek dinner on December 13 over the recurring conflict and give B a copied raspberry breakfast. On December 21 the newly visible January 3 conflict triggers recovery. Opening B crashes [the breakfast editor](../web/src/components/RefeedBreakfast.tsx#L21). | Provide saved editions during recovery, handle missing recipes visibly and test a rollover with expiring swaps. | |
| P2 | [Text import](../web/src/domain/catalog/import.ts#L175) strips a decimal as a list marker. `1.5 hours` becomes `5 hours` and `2.25 tsp` becomes `25 tsp`. | Require a clear list delimiter. Test numbered steps and decimal-leading lines together. | `directions` |
| P2 | A pinned salmon dinner with a family-only fish exclusion has no adult conflict. [PlanBuilder](../web/src/features/household/PlanBuilder.tsx#L64) hides the option to replace conflicting swaps. | Match family conflicts against household swaps by date and slot. Test keeping unrelated swaps. | |
| P2 | [Profile preview](../web/src/features/household/ProfileForm.tsx#L390) counts a fixed breakfast as a full meal allowance. For a 2,400 average with fast and feast off, 1,000 / 500 limits and a quarter raspberry breakfast, Tuesday capacity is 2,586 against 2,897. Preview shows no gap. | Use the configured portion and [solver capacity](../web/src/domain/nutrition/scaler.ts#L63) in the preview. | |
| P2 | [Repair](../web/src/app/regenerate.ts#L216) can keep seven individually acceptable 1,645 kcal days after changing a target to 1,600. The week misses by 315 against a 280 limit. Replacing one 234 g oats dinner with 210 g yields a feasible +224 week. No invalid result was published. | Retry alternate dishes on weekly drift. Compare small menus to exhaustive weekly combinations. | |
| P3 | Four approved cinnamon amounts with denominators 999983, 999979, 999961 and 999959 produce a 50-character exact aggregate. The [history schema](../web/src/data/history.ts#L13) permits 48 and blocks saving a solved menu. | Align input and aggregate bounds. Test approval through publication and restore without losing precision. | |

The original weekly fuzzer checked the solver's choices for a given menu. 4D added an end-to-end comparison for a small recipe library and a recovery screen test. The menu search remains bounded.
