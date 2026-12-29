# Android 0.5.2 review follow-up

**December 29, 2026** · Reviewed release `58cd304` · [Original brief](android-0.5.2-review-brief.md)

## Decision

Build 3 can proceed to supervised testing with disposable accounts. Verify browser and installed-app sign-in separately. Hold live cart testing until the Android return is registered with Kroger. Keep the Play internal track on hold pending the device checks, account guidance from Google, signing setup and publisher review.

The following changes are local. The deployed Worker, database and signed build 3 packages still contain the reviewed release. For a new installation package, use a higher version code and repeat the signing and device checks.

## Findings and verification

1. **Orphaned legacy invitations.** The database fixture reproduced a surviving owner's rejected save after migration nine. An accepted invitation referred to a profile that no longer existed. Run the [preflight](../../supabase/checks/profile_erasure_preflight.sql) on migration eight with writes paused. On a database already at nine, the [follow-up migration](../../supabase/migrations/20261229181248_profile_reservations.sql) stops if an assigned profile lacks its identity key. Neither check infers a new identity. The regression test restores the known synthetic profile, verifies that an unmatched save is still rejected, then saves a weigh-in with the verified key. Actual orphaned records need individual reconciliation.
2. **Departed adults.** The owner roster reports reserved profile IDs without former email addresses. The invitation form offers only eligible returning profiles and excludes those profiles from the owner's own choices. Backup preview stops before history retrieval. Late departures receive the same explanation when the server rejects a restore or invitation. Existing HTTP 422 and 409 statuses remain compatible with build 3.
3. **Device cleanup.** Failed removal now identifies Android app storage or browser site data and warns about offline restart. The test blocks writes to both storage areas, checks that the current page hides the old copy, then verifies a retry. If both stores remain read-only, the old copy may reappear after restart. Complete cleanup before sharing the device.

## PostgreSQL concurrency

Two independent PostgreSQL 17.12 connections ran at READ COMMITTED on disposable local clusters. Each row ran five times on build 3's nine migrations and five times on the ten-migration candidate. Each second connection had an ungranted lock in `pg_locks` and the first connection appeared in `pg_blocking_pids` before commit. **40 of 40 waits passed on each schema, with zero deadlocks.**

| First transaction | Waiting transaction | Observed outcome |
| --- | --- | --- |
| Leave | Delete | The original confirmation became stale. Deletion required fresh confirmation. |
| Delete | Leave | The stale departure returned a conflict. |
| Restore | Delete | The restore committed. Erasure removed B and preserved A's restored portions. |
| Delete | Restore | The stale restore returned a conflict. |
| Restore | Leave | The restore committed. B left and the profile stayed reserved. |
| Leave | Restore | The restore stopped on the reservation. |
| Invite C | Delete B | The invitation for a different profile survived B's erasure. |
| Delete B | Invite C | The owner could invite C after erasure. |

These checks use synthetic profiles and an Auth fixture. They verify the database functions and triggers, including preservation of A's original quantities. The hosted Supabase environment and actual mail delivery need separate checks.

## Local checks

- All 355 web tests passed across 40 files, including the migration, reservation, Worker and storage regressions. Lint, type checking, production build, hosting checks and Worker dry run passed. Supabase database advisors reported no error-level issues on the local fixture.
- All 4,250 generated cases passed with seed `20261229`.
- The Chrome replay passed 18 scenarios and seven regression checks against the local web build and ten migrations. The test harness used the updated Android cleanup button label. No new signed APK was tested.
- The separate PostgreSQL replay kit contains the Windows runner, locked dependencies, migrations, synthetic fixture, test code and per-transaction results. Run `npm.cmd ci --ignore-scripts`, then `.\run.ps1 -Build3` and `.\run.ps1` in its extracted directory.

## Remaining checks

Use the [installed-app guide](../android-capacitor.md) for the build 1 upgrade, sign-in and invitation links, reboot and notifications, native file picker, printing, offline restart and policy links. Repeat both reviewer roles on actual Android. Preserve the locally signed App Link certificate when adding the Play signing certificate. Revisit provider retention, the support process and [Play declarations](../google-play.md) before submission.
