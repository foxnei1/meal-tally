# Meal Tally Android follow-up

**Independent review · December 29, 2026 · Local source candidate**

Should we apply migration ten and prepare a new signed Android build for supervised phone testing? Give a separate decision for each step. Lead with anything that could block an owner’s edits, expose a former member’s data or prevent recovery.

## Scope and boundaries

Review `71736e2..f5646ce` on local `main`. The exact candidate is `f5646cea097f747067560543850daa2751a3571c`. The deployed pilot and the signed Android 0.5.2 build 3 use `58cd304` and migration nine. The candidate has no signed APK or AAB. The [follow-up report](android-0.5.2-follow-up.md) gives the author’s results.

Use disposable local databases and synthetic records. Leave the checkout, hosted services, signing files, user accounts and devices unchanged. Keep private data and credentials out of the report.

## Three findings to recheck

### 1. An accepted invitation has no corresponding profile

Start with migrations one through eight. Give former member B an accepted invitation, remove profile B from the plan, then run `supabase/checks/profile_erasure_preflight.sql`. Confirm the check stops before any write. Repeat with two former members assigned the same slot, an unbound invitation and a clean active household. Distinguish an accepted invitation from a pending one.

In a separate fixture, skip the preflight and reproduce the owner’s blocked save after migration nine. Migration ten must stop on the missing identity key. Verify that a failed check preserves history and that the rollout guide covers both starting states. Restore the known fixture identity, retry, save an A weigh-in and confirm an incorrect B mapping still fails. Start in `web/server/erasureMigration.test.ts`.

### 2. A departed member has a reserved profile

Test leave and owner removal. Verify that only the owner sees reserved profile IDs, with no former addresses. Add another free profile. Check which profiles the owner can link and whom they can invite. Verify the original member can return and the restriction clears on rejoin or deletion.

For both restore and invite, have B leave before A opens the form. Repeat with B leaving after preview but before submission. Expect clear guidance, no unwanted delivery and no unintended save. Check HTTP 409 and 422 with current and older response shapes. Try an ordinary address conflict while a reservation exists and assess whether the explanation is accurate.

### 3. Device cleanup fails

Block writes to both storage areas. Test confirmed deletion and removal of an offline copy. Check the Android and browser instructions, the offline restart warning and the retry. Replace the stored copy with another account’s data before retrying. It must survive. Distinguish what stays hidden on the current page from what can return after a cold restart.

---

## Replay on this Windows machine

The local repository is `$HOME\meal-tally`. Open PowerShell in the supplied review folder or the extracted review ZIP. Run in a fresh temporary directory so generated files stay separate from the signed release. Node 24, Chrome and Playwright Core 1.66.0 were used here.

```powershell
$kit = (Get-Location).Path
$work = Join-Path $env:TEMP ("mt-review-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $work | Out-Null
git -C "$HOME/meal-tally" diff --check 71736e2..f5646ce
Expand-Archive "$kit/source-f5646ce.zip" "$work/source"
Expand-Archive "$kit/Meal-Tally-Postgres-Erasure-Replay.zip" "$work/pg"
Set-Location "$work/source/web"
$env:VITEST_MAX_WORKERS = '4'
npm.cmd ci
npm.cmd run check
npm.cmd run check:worker
$env:PILOT_ASSETS = "$work/source/web/dist"
node.exe "$kit/two-phones.mjs"
npm.cmd run fuzz -- portions recipes history directions --runs 1000 --seed 20261229
npm.cmd run fuzz -- menus backups restore linked draft --runs 50 --seed 20261229
Set-Location "$work/pg"
npm.cmd ci --ignore-scripts
.\run.ps1 -Build3
.\run.ps1
```

Check each exit code before continuing. The replay defaults to Playwright Core in `$env:TEMP\meal-tally-design\node_modules\playwright-core`. If using a different installation, set `PLAYWRIGHT_CORE` to its absolute package path. The supplied script uses the new Android cleanup button label. Use the rebuilt web files via `PILOT_ASSETS`. The live smoke check targets a different bundle.

## Evidence to collect

- **Application** — Expect 355 tests across 40 files, 4,250 generated cases and a successful Worker dry run. The Chrome replay should finish with 18 scenarios, seven probes and zero open findings. The Android bridge and external providers are simulated.
- **Database** — Review both JSON reports and compare the SQL digests to the source. Each run should show 40 actual waits across eight orderings at READ COMMITTED, with distinct backends, the expected blocking PID and zero deadlocks. Inspect the surviving plate, stale restore, deletion confirmation and reservation assertions. Identify any important ordering left untested.

## Return the decision

Give **Proceed**, **Proceed with conditions** or **Hold** for the migration and for preparing the next Android build. Rate each finding **Pass**, **Fail** or **Unverified**. For failures include severity, file and line, setup, minimal reproduction, impact, expected and observed results and a regression test. Separate device and provider checks from local findings. Leave implementation changes to the project team.
