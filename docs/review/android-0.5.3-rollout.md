# Meal Tally 0.5.3 rollout

December 29, 2026 · Android build 4 · `dev.turntally.mealtally`

**Ready for a supervised Android walkthrough with disposable accounts.** The [web pilot](https://meal-tally.turntally-family.workers.dev/) is live. The APK and AAB are signed locally. Neither has been uploaded to Google Play.

## Database and Worker

The [review fixes](android-predeployment-checks.md) shipped from `901d078`. The database had nine migrations. The dry run identified only `20261229181248_profile_reservations.sql`. The full profile preflight passed before and during the API pause. A temporary Windows user-encrypted recovery copy contained the application tables and affected function definitions. Its contents were verified before migration.

The API was in maintenance for about 16 seconds between Cloudflare deployments. The first verification query attempted to call a private helper as the CLI read-only role, which lacked execute permission. The rollout returned traffic to the compatible build 3 Worker while verification finished. A read-only transaction using the intended authenticated role without a user returned an empty reservation list. The checks verified the trigger, conflict handling, restore guard and grants. No permissions were changed to run the checks.

The contents of all six application tables matched the recovery copy before switching to the new Worker and again after the live checks. The temporary copy was removed. Supabase reported no error-level advisor findings.

Cloudflare deployment `d0216b80-dd49-45c1-bbaf-7342155e4852` routed 100% of traffic to Worker version `476d01ed-ea10-452c-943f-f0dee189958d`. Two checks saw a different bundle during propagation. Five consecutive `npm run check:pilot -- --require-review` runs then passed, including both policy pages, the App Links file, signed-out routes and callbacks. In separate mobile-sized Chrome contexts both live reviewer demo roles selected the expected adult, saved a synthetic entry and signed out without a session cookie or additional API requests after demo entry.

## Build verification

- All 362 web tests passed across 40 files. Lint, type checking, production build, hosting checks and Wrangler dry run passed. The [predeployment run](android-predeployment-checks.md) also covered 4,250 fuzz cases and 110 PostgreSQL waits.
- Capacitor synced the deployed web build. Gradle produced the debug app, instrumentation APK, release APK and AAB. The Windows VM had no emulator installed and Windows Hypervisor Platform was disabled. The instrumentation APK was compiled only.
- Both compiled manifests identify version 0.5.3, code 4, min SDK 26 and target SDK 37. Backup and cleartext traffic are disabled. The verified link paths are `/api/auth/android`, `/api/kroger/cart/android` and `/join`.
- APK signature v2 and alignment passed. The certificate matches the hosted association file and the original build 1 APK. Bundletool validation and JAR signature verification passed. Jarsigner reported the self-signed upload certificate, untrusted chain, absence of a signing timestamp and unsigned file attributes. All 493 AAB payload entries verified against the published upload certificate.
- All 125 packaged web files match between APK and AAB. Of these, 123 match the production build and two are empty Cordova stubs. The App Links association file stays on the web. The local two-phone replay ran against assets extracted from the release APK with 18 scenarios, seven probes and 186 simulated Worker requests. No open findings.

| Package | SHA-256 |
| --- | --- |
| `Meal-Tally-0.5.3.apk` | `BE37D8CB01836A96CE3AB98FBF6BD07C7C28E561144B1BDCDAB510FE3E570265` |
| `Meal-Tally-0.5.3.aab` | `45F8C95D0A1B3E14713616A88182818F86510A4CE88CD44474AB527ADC353B99` |

## Still open

Use the [Android guide](../android-capacitor.md) for the build 1 upgrade, fresh installation, live mail, link routing, reminder delivery, native files and printing, offline recovery, profile reservations and both demo roles. Hold live cart testing until the Kroger Android redirect is confirmed. Hold the Play track pending the physical tests, account guidance, Play signing association and [publisher review](../google-play.md).
