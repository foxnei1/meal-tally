# Meal Tally for Android

**External review · 0.5.2 (3) · December 29, 2026**

Can we start a supervised two-phone trial of the installed app with disposable accounts? Give a **Proceed**, **Proceed with conditions** or **Hold** decision. Identify any separate conditions for the Play internal track. A successful web trial on December 28 covered the browser only.

## Review target

| Item | Evidence |
| --- | --- |
| Change under review | `46c1acc..58cd304` on main, 69 files. Use `18e4d1b..58cd304` for the full Android introduction if you have the repository. |
| Exact source | `58cd304ebdf8809d760a5328a2f038793030e902` |
| Android | `dev.turntally.mealtally` · version code 3 · target API 37. Use build 1 for the upgrade test. Keep build 2 on hold. |
| Hosted pilot | [Planner](https://meal-tally.turntally-family.workers.dev/) · [Privacy](https://meal-tally.turntally-family.workers.dev/privacy/) · [Account deletion](https://meal-tally.turntally-family.workers.dev/delete-account/) · [App Links](https://meal-tally.turntally-family.workers.dev/.well-known/assetlinks.json) |

## Deployment evidence

On December 29 the pilot added the Android Auth return, retained the web callback and invitation route, and updated the Kroger cart relay to version 8. The confirmation and sign-in templates match the release. Live delivery needs a test inbox.

The API paused for about 17 seconds between Cloudflare deployments. With a protected recovery copy in place, we applied migration nine, `20261229054622_profile_erasure.sql`. Six triggers were enabled. The linked household advanced one generation. The remaining plans stayed unchanged. Comparisons of plans, profile data, drafts, memberships and archived weeks matched after excluding the new profile keys. The temporary copy was then removed.

Worker `a2a6c4c6-404f-4ba1-8633-b8dea79a8d80` received 100% of traffic in deployment `65f45f2d-daff-463c-a551-4d1d71b7bc03`. Two early smoke checks saw HTTP 503 during propagation. Repeated checks passed afterward. Both policy pages opened with JavaScript off. On a 360 px browser, both hosted demo roles opened the expected adult, saved a synthetic weight and signed out. No session cookie was issued and no additional API calls followed entry into the demo.

## Review boundaries

Keep the hosted pilot read-only. Use the public links above or the supplied smoke check. Run all mutations, failure simulations and concurrency checks in isolated fixtures. Coordinate physical tests and live provider use with the pilot owner. Exclude real household data, email links, access codes and credentials from reports and recordings.

---

## Five checks to prioritize

### 1. Delete a person without losing the other diners

Start one migration behind. Give B a distinctive 187 lb entry, saved plates and a custom meal in two households, one current and one former. Migrate and compare the original quantities. Try leaving, owner removal and rejoining. The same verified adult can return. A replacement must never inherit the reserved profile. Reject reversed profile mappings, duplicated identity and stale cloud backups.

Delete B in the fixture. Check journals, settings, setup drafts, history, unbound invitations and the next backup. Invite C and confirm the weight stays absent. Compare A’s exact quantities and retained recipes. Active checks reset. Historical checks survive where applicable. Recompute raw bags per original bag with half-ounce rounding and use catalog packs for historical purchases.

Repeat with a shared owner, a sole owner, a disabled erasure trigger and an interrupted confirmation. A shared owner or incomplete installation must block deletion. If available, use two real PostgreSQL connections to overlap departure, deletion and restore in both orders. Record waits and outcomes separately from PGlite.

Start with `web/server/erasureMigration.test.ts`, `household.test.ts`, `hosted/erasedWeek.test.ts` and migration nine.

### 2. Recover when device cleanup fails

Make storage removal fail during confirmed deletion. Restart offline and retry. Confirm the old copy stays hidden, a retry clears it and a late retry spares another account’s copy. Check a sibling tab and a lost response. If both stores reject all writes, protection can last only for the current page. Assess the warning. See `offline.ts` and `HostedApp.test.tsx`.

### 3. Keep the right person and date on a reminder

Select B while signed in as A. Edit yesterday and tap a weigh-in alert. Cancel must preserve the edit. Accept must open today in the household time zone. Refresh the plan, interrupt history loading and retry. Verify B stays selected. Check permission loss, sign-out and revocation cancel pending alerts. See `web/src/native/notifications.test.tsx`.

### 4. Preserve valid drafts and discard erased ones

With an unsaved change or conflict, open Account, Privacy policy, Account deletion and Open planner. Recover the same draft. Repeat after another device erases a member. Once the newer plan loads, no stale editor, draft download or restore may bring that data back. See `HouseholdSync.test.tsx` and `PrivacyLinks.tsx`.

### 5. Separate the app, browser and demo

Check that Android claims only `/join`, `/api/auth/android` and `/api/kroger/cart/android`. Check browser fallback strips queries and fragments. Test cancellation, stale returns and duplicate cart callbacks locally. Run each demo role twice. Confirm fresh data, expiry, no live provider calls or account cookies, and no change to a real session in another tab. Verify a missing demo setting hides entry. Compare both public pages with actual behavior and `docs/google-play.md`.

---

## Reproduce the release checks

The review ZIP contains a source snapshot of the application and its build inputs, the change patch, the APK’s web files in `apk-web`, a replay script, two logs, package hashes and a phone checklist. The patch is already applied. The source includes the pre-deployment Play worksheet. Use this brief for live status. Signed installers, signing material, credentials and live data are excluded.

Extract the review ZIP to a short local path and open PowerShell there. Use Node 24, npm and Chrome. The example installs Playwright Core outside the app. Set `CHROME` if Chrome is outside the default Windows location. Leave `PILOT_ASSETS` unset to test the supplied APK assets.

```powershell
$review = (Get-Location).Path
Expand-Archive ./source-58cd304.zip -DestinationPath ./source
npm.cmd install --prefix ./tools --no-save playwright-core@1.66.0
$env:PLAYWRIGHT_CORE = "$review/tools/node_modules/playwright-core"
$env:VITEST_MAX_WORKERS = '4'
Set-Location ./source/web
npm.cmd ci
npm.cmd run check
npm.cmd run check:worker
node.exe "$review/two-phones.mjs"
npm.cmd run fuzz -- portions recipes history directions --runs 1000 --seed 20261229
npm.cmd run fuzz -- menus backups restore linked draft --runs 50 --seed 20261229
```

**Optional live smoke check.** Run `npm.cmd run check:pilot -- --require-review` from the same directory with the release build in `dist`. The check compares deployed files and signed-out responses. A newer deployment or changed line endings can produce a mismatch. Record the deployed version and bundle name before attributing a failure.

## Expected baseline

- **Local build** — 349 tests across 40 files, 4,250 generated cases, lint, type checks, production build, hosting checks and Worker dry run passed. APK signature, AAB validation and packaged asset comparisons passed. The clean rebuild matched all 124 release web files. Instrumentation was built only.
- **Replay** — Expect 18 scenarios, seven regression checks, zero open findings and exit 0. Request counts vary with polling. The replay runs the Worker handlers and nine migrations in PGlite. Chrome emulates two touch devices. Android, identity, mail, retailer and remote storage services are simulated. Exit 1 means an interrupted or failed step. Exit 2 indicates a reproduced regression.

## Report the decision

For each check give **Pass**, **Fail** or **Unverified** and the evidence. Lead with blockers. For failures include severity, revision, file or screen, shortest reproduction, expected and actual results, impact and a regression test. Label device, hosted, local and simulated evidence separately.

List outstanding conditions by owner. The pilot operator still needs to verify actual browser and installed-app mail links, upgrades, Android notifications, file handling, printing and offline restart. The operator must confirm the Android return in Kroger’s developer console before live cart testing. The publisher must confirm account eligibility, retention practices, disclosures and the Play signing certificate before distribution. No Play upload has occurred.
