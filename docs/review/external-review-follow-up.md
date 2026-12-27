# Meal Tally follow-up review

Please recheck the five findings from the review of `54f5dba..ec9e1ac`. The fixes are in `9aff6a0` (cloud and account changes) and `e380e9a` (recipes and family portions). Use `7e34a27..e380e9a` for the code diff. The final documentation commit adds this note.

## Recheck the release blocker first

On a disposable household last saved in m1a.1, let the **invited adult** make the first full edit in m1a.2. Start from a fresh copy for each of the four operations below. Leave the owner idle.

| Operation | Expected result |
| --- | --- |
| Log a weigh-in | The journal changes and the owner sees the same entry. |
| Check one grocery, then change the budget | The check can leave the old catalog in place. The budget edit advances it and succeeds. |
| Change a schedule or swap a meal | The settings edit succeeds with the next revision. |
| Publish a week | The plan and new week use the same catalog. Previously saved weeks keep their original quantities. |

Also try an unrelated journal and budget change in one adult edit, a stale version, an unknown catalog, a downgrade and an adult restore. Each must fail. The new migration compares only the reviewed catalog pair and keeps the ordinary permissions and revision checks.

## Recheck the other four findings

1. **Concurrent invitations.** Use two Postgres connections at READ COMMITTED. Begin a transaction, accept a valid invitation and leave the transaction open. While a second owner invites the same address, verify the second connection waits on the address lock. Commit the join. Expect a conflict, one membership and no pending invite. Repeat with the other transaction holding the address lock first. We reproduced a stranded invite on Postgres 17.12 before the migration. Applying migration `20261227214527` released it, retained the accepted invite and passed both orderings.
2. **Older tabs.** Submit an m1a.1 save, adult edit or restore to the updated Worker. Also try a check without a catalog. Expect HTTP 400 before any write RPC. Confirm that m1a.2 can still read old plans and restore an original, verified backup. Old tabs can show a generic verification error. Preserve edits, reload both phones online and compare the latest cloud plan before retrying.
3. **Cooking for different portions.** Check the potato, chickpea and oat amounts before they go into a pan. Follow the tortilla, shakshuka, berry, pear and mushroom oat recipes with unequal amounts. For Greek chicken, choose **Compare everyone** in the portion selector. With a half-size family serving, compare 6, 8 and 3 oz of cooked chicken and 2½, 2 and 1 tsp of oil against the printed sheet. Keep each bowl with its plate. Record whether the scale can measure 0.5 g of oregano.
4. **Failed restore.** Drop the response when restoring a revision-5 backup with history over revision 1. Reconnect and download the draft. Check that it contains the imported revision and weeks. Submit a different edit and try **Download earlier draft**. The original file contents should still be recoverable. Revoking access must prevent further downloads.

The sign-out reminder now identifies an earlier unconfirmed deletion request. Choosing **Keep browser copy** should leave the local plan intact.

## Reproduce the checks

Extract the package and run the following from a clone containing `54f5dba`, with the bundle in the current directory. Use Node 24 and an isolated Python 3.13 or 3.14 environment.

```sh
git bundle verify ./meal-tally-follow-up.bundle
git fetch ./meal-tally-follow-up.bundle refs/heads/main
git worktree add --detach ../meal-tally-recheck FETCH_HEAD
cd ../meal-tally-recheck
git diff --check 7e34a27..HEAD
python -m pip install -r requirements.txt
python reference/python/golden.py --check
python -m pytest reference/python/tests -q
cd web
npm ci
npm run check
npm run check:worker
npm run fuzz -- portions recipes history directions --runs 1000 --seed 20261227
npm run fuzz -- menus restore backups linked draft --runs 50 --seed 20261227
```

Local checks passed 305 web tests, 193 Python tests, 39 reference fixtures, 4,250 generated cases and Worker dry-run packaging. The automated database tests use PGlite. The two-connection Postgres test ran separately. Chrome checks covered three and six diners at widths from 320 to 430 pixels and nine one-page recipe prints.

Please report any remaining blocker, the build and devices used, and any checks you could not run. The new migration and matching Worker and web build still need deployment in the order listed in `docs/web-pilot/hosting.md`. Physical phones, live mail delivery, kitchen trials and Kroger authorization remain unverified. Use synthetic data and keep account details, links and backup files private.
