# Meal Tally 0.5.4 · Android build 5

[Download page](https://meal-tally.turntally-family.workers.dev/android) · [Pilot walkthrough](../android-capacitor.md) · [Publishing procedure](../android-installer.md) · [Roadmap](../roadmap.md)

Build 5 ships [kitchen directions 1.3](kitchen-directions-1.3.md) for all 48 dishes. Catalog `m1a.2`, quantities and the database schema are unchanged from [build 4](android-0.5.3-rollout.md).

## Rollout

The private installer was deployed first. The main Worker serves the download to signed-in Meal Tally users, including those without a household. The QR code links to the sign-in page. The APK can be shared after download. The Play bundle remains local.

| Release component | Identifier |
| --- | --- |
| Private installer version | `f3b28b79-01cf-44e2-8052-c70d0269a836` |
| Website and Worker version | `d5a7676a-d4ce-46f1-8e5a-24a73fe7460a` |
| Deployment at 100% | `6908fe62-dad8-4054-b9f3-e762a281c2a5` |

| Signed file | Bytes | SHA-256 |
| --- | ---: | --- |
| Meal-Tally-0.5.4.apk | 10,473,952 | `90807cdb3f8fd5edfac2c45d5e8ed270e4b770235bfe234c4afe9699bdb2e47c` |
| Meal-Tally-0.5.4.aab | 11,091,184 | `7fb2c80a7ee9c55168e7efd9e93a45ce3730428a3923a54aac00e88d2ca119cf` |

## Verification

- The web build, lint, type checks, 367 web tests, 195 Python tests, 39 fixtures, 4,250 fuzz cases (seed 20261229) and Worker dry run passed. Focused tests ran again with the final release metadata.
- The APK passed alignment and signature verification with the existing certificate. The AAB passed bundletool validation and its payload signatures matched the certificate. Both packages contain the same 126 web files.
- Chrome tested the download with a simulated account and verified the saved APK checksum. A local Worker pair delivered the signed file through the service binding and returned 404 for direct HTTP and a mismatched release digest.
- The two-phone simulation using the APK assets passed 18 scenarios and seven probes across 187 Worker requests.
- Three hosted pilot checks passed with the reviewer demo enabled. A separate 360 px Chrome check opened the site link, reloaded the download page, matched the QR asset and verified that both signed-out API calls returned 401 with caching disabled.

## Remaining pilot checks

Use a disposable account to sign in from the live page and verify the download on an Android phone. Test a fresh install and an in-place update on separate devices. Check real email links, offline restart, reminders, file handling, print and both demo roles. Use the physical kitchen trials to verify timing, portions and yields. Hold live cart authorization until the Kroger Android redirect is registered. Google Play distribution is in Phase 3.
