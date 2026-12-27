# Meal Tally · Round 2 external review

**Can we open the two-phone Android pilot?** Recommend **Proceed**, **Proceed with conditions** or **Hold**. The previous review found that an invited adult could read an upgraded household but could not save a full edit until the owner saved first. Test that case before the owner changes anything.

## What changed

Review `7e34a27..e380e9a` in `foxnei1/meal-tally`. The last application commit is `e380e9a2a80ec7fb87ee682534a9333f679c9558`. Later commits contain review notes only. Use `54f5dba` for the original m1a.1 client and `7e34a27` for the first m1a.2 build.

| Commit | Review focus | Start here |
| --- | --- | --- |
| `9aff6a0` | Catalog upgrades, invitations, stale writes and draft recovery | [Migration](../../supabase/migrations/20261227214527_household_catalog_and_join.sql), [household tests](../../web/server/household.test.ts), [Worker tests](../../web/server/hosted/worker.test.ts), [sync tests](../../web/src/features/sync/HouseholdSync.test.tsx) |
| `e380e9a` | Shared meals, printable directions and family estimates | [Recipe methods](../../reference/python/recipes.json), [portion table](../../web/src/features/planner/BatchTable.tsx), [recipe booklet](../library/recipes.pdf) |

## Five findings to verify

1. **Invited adult saves first.** On a disposable two-login household last saved in m1a.1, upgrade to m1a.2. Start each attempt from a fresh copy. As the invited adult, try a weigh-in, a grocery check followed by a budget edit, a schedule change and a week publication. Confirm each full edit advances the version once and appears for the owner. Compare an earlier saved week. Reject a combined journal and pricing edit, a stale version, an unknown catalog, a downgrade and an adult restore.
2. **Two households compete for one address.** Use two PostgreSQL connections at READ COMMITTED. Hold a successful join open while a second owner invites that address. Check the wait in `pg_locks`, then commit. Repeat with the second transaction holding the address lock first. Expect one membership, zero pending invites and a conflict for the second owner. Check the migration clears a stranded reservation and preserves accepted invitations. Record any deadlock or timeout.
3. **A tab stays open during rollout.** Send an old owner save, adult edit, restore and unversioned grocery check to the new Worker. Expect HTTP 400, no write RPC and no version change. Reload both phones online and retry once. Verify the new app can read old plans and restore a verified m1a.1 backup. Record the message and recovery steps on the stale tab.
4. **Two plates need different amounts.** Follow the first meals with unequal portions of raw potato, cooked chickpeas and dry oats. Identify any step that pools them. For Tuesday’s Greek chicken, add a half-size family serving and choose **Compare everyone**. Compare phone and print amounts with the table below. Try six diners on a narrow screen and check the ingredient stays visible as you scroll. Record whether a kitchen scale can resolve 0.5 g of oregano.
5. **An owner loses the restore response.** Restore revision 5 over cloud revision 1. Interrupt the response, reconnect and use **Download my draft**. Verify the imported revision and its saved week. Submit a different edit, then verify **Download earlier draft** still returns the original restore. Expect no second write. Revoke membership before downloading again and confirm access stops. Repeat with a version conflict.

| Greek chicken | Adult A | Adult B | Family estimate | Total |
| --- | ---: | ---: | ---: | ---: |
| Cooked chicken | 6 oz | 8 oz | 3 oz | 17 oz |
| Cooked quinoa | 300 g | 350 g | 100 g | 750 g |
| Olive oil | 2½ tsp | 2 tsp | 1 tsp | 5½ tsp |

**One more account check.** After an unconfirmed deletion and a later sign-out, choose **Keep browser copy**. Verify that the plan remains and the next user never sees the reminder.

## Run the review

Use a disposable clone containing `54f5dba`. Put the package’s incremental bundle in the clone root. Run these commands from that root with Node 24 and an isolated Python 3.13 or 3.14 environment.

```sh
git bundle verify ./meal-tally-round-2.bundle
git fetch ./meal-tally-round-2.bundle refs/heads/main
git worktree add --detach ../meal-tally-round-2-checkout FETCH_HEAD
cd ../meal-tally-round-2-checkout
git diff --check 7e34a27..HEAD
git diff --stat 7e34a27..e380e9a
python -m pip install -r requirements.txt
python reference/python/golden.py --check
python -m pytest reference/python/tests -q
cd web
npm ci
npm run check
npm run check:worker
```

The package includes two synthetic backups in `Samples/`. Each contains the week of June 14, 2026 with 30 grocery items and seven bags. Use `m1a.1-rev1.json` for compatibility and `m1a.2-rev5.json` for interrupted restores. **Restoring the old file through the new app upgrades it.** For finding 1, create the original cloud state using the old build or the database fixture. Keep the owner idle after upgrading.

The default database tests use PGlite. Run finding 2 separately with two real connections. For an authorized test deployment, follow the [release order](../web-pilot/hosting.md#milestone-4e-release) through migration `20261227214527` and the [two-phone guide](../web-pilot/two-phone-testing.md). Verify the build on each device. Use test accounts only.

## Return the decision

Give each finding a **Pass**, **Fail** or **Unverified** with the evidence that supports it. Lead with any remaining blocker. For a failure, include the build, file or screen, setup, shortest reproduction, expected and observed results, impact and a regression test. List any conditions for opening the pilot. Keep personal data, credentials, links containing codes and real backups out of the report.

The previous local run passed 305 web tests, 193 Python tests, 39 reference cases and 4,250 generated cases. The [follow-up notes](external-review-follow-up.md) include replay commands. Physical Android devices, live mail delivery, actual cooking and live Kroger authorization remain unverified. Report those separately from simulated checks.
