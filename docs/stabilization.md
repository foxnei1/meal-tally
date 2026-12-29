# 4D · Stabilization before Android

The local build addresses all 22 findings from the [Milestone 0–4 review](milestone-review.md). The nine examples that failed under the original fuzz seed now pass. The [4E pilot](web-pilot/hosting.md#4e-pilot-results) subsequently passed the hosted two-phone check on Android, including live email delivery.

## Before restoring a household

1. Save the current household with **Backups → Download backup**. Keep this unencrypted file private.
2. For a sync conflict, stay connected and choose **Download my draft**. The recovered file combines saved week versions from the current household with the versions in the draft. **Restoring it can overwrite newer settings, checks and log entries.** Review these edits before replacing the household.
3. Keep earlier `unsaved-meal-tally-…` files for reference. They can omit saved weeks. The restore screen blocks that filename and warns when an incoming archive contains fewer versions. Renaming a file cannot recover missing history.
4. The owner must match each linked account and active invitation to a distinct imported adult. Check these choices and the saved week count in the preview. Existing household permissions stay in place.

When updating the [pilot](web-pilot/hosting.md), release the web build and Worker together and refresh other open tabs. Version 6 now allows a manual product label on a checked purchase. Earlier records take the label from the selected offer when available. No database migration is required.

## What changed

### 0 · One week for two

The Python engine checks exclusion lists, ingredient IDs and tags before solving. The [print packet](milestone-0/week-for-two.pdf) distinguishes dry oats from cooked rice and drained pulses. All four CSV ledgers stayed the same. The private two-person food walkthrough was outside this check.

### 1 · Schedules and calculations

- Skipped and repeated local times are checked even with 18/6 off. The calendar handles adjacent weeks across a clock change without crashing.
- Entering maintenance directly retains a supplied weight for the §4.1 warning. Both engines now check the warning after portions resolve.
- All 39 v1 fixtures matched. The browser also supports optional refeed, breakfast, gain and adjustments beyond that comparison.

### 2 · Shopping, prep and saved weeks

- When the lead fasts, the family joins the earliest shared dinner. Reassigning IDs during restore leaves portions and grocery totals stable. The fasting gap uses the adjacent schedule even outside the visible weeks.
- [Saved week checks](../web/src/data/history.test.ts) reconcile plates, ingredients, prep flags, raw amounts, shopping units and required totals. Purchases below the required amount are rejected. Historical records lack package sizes, so surplus is allowed. Prep labels use catalog tags.
- Batch prep shows each raw ingredient separately. A family-only snack keeps its slot label.
- Equivalent package quantities may differ by up to 2% for rounding. A larger discrepancy requires confirmation. Changing a manual product name clears the check. A price-only update keeps it.

### 3 · Household access, sync and progress

- Conflict downloads and reviewed account matches follow the restore procedure above. Matches apply across schedules, journals, recipes, ratings and saved portions.
- A denied edit triggers a membership check. A confirmed member can recover their work. Revocation clears access. **Clear all** requires the current revision even for a single checked item.
- The [offline tests](../web/src/features/sync/HouseholdSync.test.tsx) cover a trusted, unexpired copy across Sunday rollover when a future clock change enters the schedule. The saved plan remains read-only.
- Excluding the first tracking week now requires all five weekly dates. The app identifies a missing date instead of substituting a nearby reading.

### 4 · Recipes and meal planning

- Recovery can open saved breakfast editions and handles a missing recipe. Import preserves decimal amounts at the beginning of instructions. Exact fractions from several recipes can be combined and saved without losing precision.
- A family-only exclusion can surface a conflicting pinned swap. The preview uses the actual fixed breakfast portion when estimating capacity.
- When individual days fit but the week drifts, the planner tries up to three viable replacements per unlocked meal for the first affected adult. The review example went from 315 kcal over target to 224, inside its 280 kcal weekly tolerance. The search keeps existing limits and tolerances. A solution requiring several changes at once can still be missed.

## Verification

| Local check | Result |
| --- | --- |
| Web checks and production build | 251 tests in 33 files passed. Lint, type checking, build and static routing passed. |
| Cloudflare Worker | Packaging dry run passed. No upload. |
| Python reference | 191 tests passed, 39 fixtures matched and six PDF pages checked. |
| [Targeted fuzzer](fuzzing.md) | 507,600 cases across 18 targets passed with seed `20261216`. All nine original failure paths passed with seed `20261215`. |
| Two Chrome sessions | Desktop and phone-sized sessions kept simultaneous checks. The phone view reloaded offline. A stale schedule edit produced a recoverable file. |

The browser walkthrough used the production bundle, a local Worker household handler and an in-memory PGlite database with the project migrations. Authentication, change notifications and transport were simulated. A linked owner restored a full backup with three saved versions and three checked purchases. Restoring the conflict file then preserved seven saved versions, the edited schedule and the owner link. All data was synthetic. No live household was changed and no email was sent.

## Two-phone acceptance checklist

Use a fresh copy for each run. The [December 28 pilot result](web-pilot/hosting.md#4e-pilot-results) covers the two-phone check as a whole. The extended cases below have no individual results recorded.

Follow the [two-phone test guide](web-pilot/two-phone-testing.md) or [print the checklist](web-pilot/two-phone-testing.pdf). Use a disposable household with fictional profiles. Record both phone models, OS and browser versions, the build, starting revision and saved week count.

- [ ] On separate phones, invite and link a second adult. Confirm each login opens the intended profile.
- [ ] Check different groceries simultaneously, then reload both phones. Verify both checks. Try **Clear all** from a stale list and confirm the conflict appears.
- [ ] Edit a schedule on one phone while the other saves a purchase. Interrupt a save, reconnect and download the recovered draft. Export a fresh full backup before restoring anything.
- [ ] On a trusted device, reload offline across Sunday. Confirm the saved dates and read-only state. Reconnect and check the latest revision.
- [ ] As owner, review the profile matches and restore each file in turn. Compare saved versions, linked profiles, intake references, meal portions, printed prep labels and purchases against the expected state for that file.
