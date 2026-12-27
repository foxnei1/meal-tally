# Meal Tally external review brief

**Decision requested** — Is this revision ready for a two-phone pilot ahead of the Android launch? Please recommend **proceed**, **proceed with conditions** or **hold**. Identify any issue that could lose household data, expose another household’s records, change a saved meal or lead a cook to serve the wrong portion.

Meal Tally plans meals for people who eat together but may have different targets. The planner calculates individual plates, then adds them for shopping and preparation. The point of this review is to check that people can recover their work and cook what the planner actually prescribed.

## Review scope

Review `54f5dba..ec9e1ac` in `foxnei1/meal-tally`. The bundle includes one later commit for this brief. The hosted pilot may run an earlier build.

| Commit | Change | Where to start |
| --- | --- | --- |
| `57f60fd` | 4E account lifecycle, session handling and interrupted saves | [Release order](../web-pilot/hosting.md#milestone-4e-release), [account tests](../../web/server/household.test.ts), [sync recovery tests](../../web/src/features/sync/HouseholdSync.test.tsx) |
| `4197703` | Catalog m1a.2, upgrade handling, smaller snacks and cooking directions | [Upgrade tests](../../web/src/data/catalogUpgrade.test.ts), [meal limits](../../web/src/app/mealLimits.test.ts), [recipe booklet](../library/recipes.pdf) |
| `ec9e1ac` | [Original catalog review](receipe_review.md), [eight trial imports](../recipe-expansion/START-HERE.txt) and [roadmap](../recipe-expansion/README.md) | Compare the original findings with the revised recipes. Treat the proposed cuisine filters, new built-ins and AI integrations as future work. |

## Priority checks

1. **Household access and recovery.** Check that competing invitations and household creation produce a single consistent membership. An owner with another linked adult must be unable to delete the household. An adult who leaves should lose access while shared records remain. Simulate a lost deletion response and an immediate 401 on sign-in. Check that sibling tabs receive one notification and another account’s browser plan stays intact. Review both new SQL migrations in order, including behavior when the deletion guard is unavailable.
2. **Interrupted edits.** Simulate a lost save response, reconnect and submit a different edit. Compare **Download earlier draft** with **Download my draft**. Each should contain the intended edit and confirmed history without silently overwriting newer work. Check the result again after membership is revoked.
3. **Upgrades and rollback.** Open an m1a.1 plan, offline copy and backup in m1a.2. Compare individual quantities, grocery totals, bags, saved weeks and logged intake before and after restore. A damaged file or unknown catalog must be rejected. Check a mixed-version pair of clients and report how a user recovers when an older build encounters a newly saved plan.
4. **Unequal portions.** In the [offline library](../library/meal-library.html), select **Three weeks → Week 1**, then Tuesday’s **Greek chicken**. Confirm that 14 oz cooked chicken splits into 6 and 8 oz, and 4½ tsp oil splits into 2½ and 2 tsp. Follow the printed steps. Can you still tell which dressing goes on each plate? In the app, repeat with a half-size family serving. Check the tortilla at its largest potato portion and the pasta bake for usable equipment, oven settings and doneness guidance.
5. **Limits and imports.** With a 500 kcal snack cap, the minimum banana oat parfait is 464.32 kcal and the orange yogurt is 478.05 kcal. Turning limits off should preserve the original portions. Check doubles, different limits for two adults, and generation versus manual swaps. Try a trial file and a user recipe with an unavailable ingredient such as lime juice. The latter should retain the original line and stay out of planning until resolved.

## Reproduce locally

Use a disposable checkout and synthetic data. Keep production accounts, email links, invitation codes, backups and credentials out of the review. Use only an authorized test deployment for the [two-phone walkthrough](../web-pilot/two-phone-testing.md). Record unavailable tests as **unverified**.

If using the accompanying incremental bundle, start in a clone containing `54f5dba` with the bundle in the current directory. Run each command after the previous one succeeds.

```sh
git bundle verify ./meal-tally-review.bundle
git fetch ./meal-tally-review.bundle refs/heads/main
git worktree add --detach ../meal-tally-external-review FETCH_HEAD
cd ../meal-tally-external-review
```

From the review checkout, use Node 24 and a fresh Python 3.13 or 3.14 virtual environment. The web checks include a disposable in-memory database. No hosted account is required.

```sh
git log --oneline 54f5dba..ec9e1ac
git diff --check 54f5dba..ec9e1ac
python -m pip install -r requirements.txt
python reference/python/golden.py --check
python -m pytest reference/python/tests -q
cd web
npm ci
npm run check
npm run fuzz -- portions recipes history directions --runs 1000 --seed 20261227
npm run fuzz -- menus restore backups --runs 50 --seed 20261227
```

For the browser walkthrough, run `npm run dev` in `web/` and use the local address it prints. The local app opens a sample household. Use the [offline library](../library/meal-library.html) for the fixed reference menus.

## Evidence and requested response

The author’s checks passed 296 web tests, 193 Python tests, 39 unchanged reference cases and 4,150 generated cases. A pre-upgrade backup was restored and exported again. Phone-sized Chrome and PDF checks covered households of two through five. Physical Android devices, live email delivery and kitchen trials remain unverified.

Please lead with your recommendation and any release blockers. For each finding, include impact, commit and file or screen, setup, reproduction steps, expected and observed behavior, and a test that would establish the fix. List the devices and builds you used and separate confirmed defects from open questions. For kitchen trials, include actual ingredient weights and identify the first step where the assigned plate became difficult to reproduce.
