# Meal Tally Android predeployment checks

December 29, 2026 · Local changes based on `34fc64d` following the review of `f5646ce`.

The three reported defects reproduced locally and passed their regression checks after the fixes. The pending migration ten supersedes the copy in the earlier review package. Migrations one through nine are unchanged. This run left the hosted database, Worker and signed build 3 untouched.

## Changes verified

- **Upgrade from migration nine.** The guard checks historical assignments alongside accepted invitations and active adults. It rejects two people assigned to the same slot, owner overlap and an unbound acceptance even when the profile already has a key. It also checks for a missing assignment or key. Repeated acceptance by the same adult and an unrelated pending invitation can proceed.
- **Invitation feedback.** Only a refusal by the reservation check produces `reason: "departed"`. Self-invitations, duplicate invitations and an adult who joined another household get an ordinary conflict. Build 3 still receives the original conflict status.
- **Reviewer demo.** Inviting a replacement to a reserved profile produces the same HTTP 409 reason as the Worker. Ordinary conflicts stay generic. A pending invitation does not clear the reservation.
- **Backup and Android wording.** Restore preview checks for departed members before comparing profile keys. Android sign-in and local plan controls refer to the app. Browser controls retain browser wording.

## Local results

| Check | Result |
| --- | --- |
| Web checks in an isolated copy | Lint, type checking, 362 tests in 40 files, production build, offline shell and hosting checks passed |
| Worker | Wrangler dry run passed |
| Fuzz tests with seed 20261229 | 4,250 passed across nine suites |
| Simulated two-phone walkthrough | 18 scenarios and seven probes passed over 185 simulated Worker requests |
| PostgreSQL 17.12 with two independent connections | 55 observed waits on build 3 and 55 on the candidate, zero deadlocks |

The PostgreSQL replay used synthetic households at READ COMMITTED. Each schema ran five rounds of eleven orderings. The original eight cover both orders of departure and deletion, restore and deletion, restore and departure, and invitation and deletion. Two more cover an invitation racing with a departure. The last runs two account deletions together when each person has a former assignment in the other household. Both households retained the surviving owner's profile, journal and saved portions. The deleted adults' assignments were gone.

The replay archive includes the SQL, runner and two result files with migration digests, backend IDs and observed lock waits. Extract it separately and follow its README. Only the candidate run executes the preflight before both migrations nine and ten.

## Release boundary

Follow the erasure rollout in `docs/android-capacitor.md`. Pause writes, invitations and deletions, preserve a recovery point, run the full preflight on build 3 and apply migration ten before releasing the matching Worker and web assets. Verify the hosted release before preparing Android 0.5.3 (build 4).

No hosted check, signing or device test was part of this run. No Android emulator was installed. Use disposable accounts for the installed-app walkthrough, including a build 1 upgrade, email links, reminders, offline recovery, file handling, printing and both demo roles. Keep live Kroger testing on hold until its Android redirect is registered. Play testing still needs the device checks, publisher account confirmation, Play signing association and retention and Data Safety review.
