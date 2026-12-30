# Meal Tally for Android

The website currently offers **0.5.4 (build 5)**. **0.5.6 (build 7)** is a local candidate for review. Each version uses the same accounts and cloud households as [Meal Tally on the web](https://meal-tally.turntally-family.workers.dev/). It has its own sign-in session, local data and reminder preferences. The [December 28 two-phone pass](web-pilot/hosting.md#4e-pilot-results) was on the hosted web app. Run these checks on both installed apps before accepting the Android release.

## Download from the website

Visit [Meal Tally for Android](https://meal-tally.turntally-family.workers.dev/android) in the browser on the phone. **Get the Android app** also appears on the web sign-in page and under **Account**. Sign in or create a verified account. A household is optional for downloading. Opening the email link in the same browser returns to the installer. The QR code opens the same page and contains no credentials.

If [Google Advanced Protection](https://support.google.com/accounts/answer/9764949?hl=en) blocks installation, leave it enabled. Use the [web planner](https://meal-tally.turntally-family.workers.dev/) on that phone and a different eligible device for the APK trial. Record the blocked install separately from a failed download or checksum mismatch.

Choose **Download APK**. The browser checks the file against the published size and SHA-256 before saving. Open the file in Downloads, install or update it and turn off any temporary install permission. If verification fails, reload the page online and retry. The installed app uses a separate session. Share the page link with testers and keep the APK itself private.

See the [build 5 release record](review/android-0.5.4-rollout.md), [release phases](roadmap.md) and [installer publishing notes](android-installer.md).

## Rollout for 0.5.6

Build 7 includes the [review follow-up](review/android-0.5.6-follow-up.md), [kitchen directions 1.3.1](review/kitchen-directions-1.3.md) and a web option for phones that restrict APK installation. It retains build 6’s sign-in and package verification changes. Builds 5–7 use the same database migration as [build 4](review/android-0.5.3-rollout.md). Keep build 1 for the update check and leave build 2 out of the pilot. Use disposable accounts.

1. Add `https://meal-tally.turntally-family.workers.dev/api/auth/android` to the Supabase Auth redirect allowlist. Preserve the exact browser callback, site URL and invitation URL. Compare [Auth configuration](../supabase/config.toml) and [email templates](../supabase/templates/) before applying. Preserve SMTP and confirmation settings.
2. For cart access, register `https://meal-tally.turntally-family.workers.dev/api/kroger/cart/android` with Kroger alongside the existing web and local redirects. Deploy the matching [Kroger cart function](../supabase/functions/kroger-cart/) with the existing hosted origin. The Worker and relay must agree on the fixed redirect during both authorization and token exchange.
3. Review the [Play worksheet](google-play.md) and both public pages. Follow the [erasure rollout](#erasure-rollout) before applying migrations. Build 7 uses migration ten. The [predeployment checks](review/android-predeployment-checks.md) cover upgrades from build 3 on migration nine. Release the matching Worker and web assets together. If using the reviewer demo, set the secret in the Play worksheet. Run `npm run check:pilot` in web or `npm run check:pilot -- --require-review` for the reviewer build. Check public privacy and deletion links, then verify browser sign-in before installing the APK.
4. Update both devices. A version 1 installation can still intercept web callbacks until updated or removed. Confirm that the app handles only the Android returns and `/join`. Test browser and installed-app sign-in separately with both clients present. Verify expired links show guidance and interrupted sign-in can restart. Test a declined Kroger authorization only once the Android redirect is registered.
5. If rollback is needed, restore the [matching installer and website](android-installer.md) together and keep supporting the installed app’s callback paths. Android upgrades require a higher version code and the same signing identity.

## Install and sign in

Once the candidate is published, download **Meal-Tally-0.5.6.apk** from the [signed-in website](https://meal-tally.turntally-family.workers.dev/android) on both phones. Verify the displayed version and build. Do this **before installing build 1** for a legacy update test. Build 1 can intercept browser sign-in. If it is already installed, temporarily disable its supported links after app sign-in to complete the website download. Re-enable them after updating. Do not downgrade a device with saved data.

1. On phone A, use a disposable older installation. Sign in and link the owner login to A via **Sync settings → Household access → Link → Your adult profile → Use this profile**. Selecting an adult in the planner is temporary. Enable a reminder for the linked adult, then install build 7 over the existing installation. Check the session, profile link, plan, reminder preferences and stale reminder cleanup. Install build 7 fresh on phone B. If prompted allow the browser or file manager to install apps, then turn that permission back off.
2. Open Android **Settings → Apps → Meal Tally → Open by default**. Check that supported links are enabled for `meal-tally.turntally-family.workers.dev`. The menu name varies by phone. If both a web shortcut and the new app are installed, launch the new app from Android Settings the first time.
3. Use a disposable household. Start sign-in in the installed app, then open the newest email link on that phone. Choose Meal Tally if prompted. The first sign-in requires internet access. If an email reader opens an embedded browser, use its external browser option. If a link opens the website and the app stays signed out, check supported links and request a fresh link from the app. Keep links and codes private.
4. Repeat the [phone check](web-pilot/phone-check.md) from the installed app. Test both an invitation and a returning sign-in. Save an Android backup using the file picker. Cancel a second export and confirm it shows a cancellation. Restore only the test backup to the test household.
5. As owner, remove the invited adult and confirm the second phone loses access on reconnect. Verify the reservation notice blocks backup preview. Invite the same adult back to the same profile, accept on phone B and preview the backup again. Cancel without replacing the household. In a separate owner demo, remove the adult and try `guest@example.test` for the reserved slot. Check for the reservation explanation. End the demo and repeat sign-in with the invited adult role.

## Verify reminders

Use **More → Reminders**. Settings apply to the selected adult on this installation. Times use the household time zone. Save the household and check **More → Week** for saved weeks. The app uses the latest matching published week for each date. It skips sample plans, drafts, missing weeks and ambiguous clock changes.

- **Phone A** allows notifications on first enablement. Choose Meal preview and Weigh-in. Set the weekly morning to a future time outside quiet hours. Check the next seven days and last refresh. Tap a reminder and verify the destination.
- **Phone B** denies notifications. Confirm the planner still works, then allow notifications in Android settings and turn a reminder on. The other phone's choices must stay unchanged.
- Set quiet hours across midnight. The start is inclusive and the end is exclusive. Check the Sunday grocery and prep times, then switch adults. The prior adult's scheduled reminders should disappear. Fasting cues default to off. Cooking stays unavailable because the catalog has no verified cooking schedule.
- Keep A offline across an upcoming alert, with the read-only copy enabled. Confirm the alert can arrive without a connection. Change the plan on B, reconnect A and compare the new schedule. Sign out of A and confirm its pending reminders stop. Reopen each app at least once a week to refresh the next seven days.
- Android can delay delivery. Never use a notification to decide whether food is safe. Record the phone models, Android versions, local times and any delay. Keep account identifiers, credentials and backup contents out of reports.
- Record the phone and OS versions for the update and fresh installation. Note whether each reminder arrived while online, offline or after a reboot.

## Regression checks on both phones

- Select adult B on a login linked to A, schedule a weigh-in, close the app without force-stopping it and tap the notification. Verify B is selected, then type a test weight. Tap a meal reminder and cancel the navigation prompt. Confirm the weight is still in the form.
- Leave the planner open overnight. Tap the next day's meal preview and check the household date. Repeat at a Sunday boundary. With both weeks saved and a Saturday fast, refresh on Sunday before the first meal and confirm the end reminder is still present.
- Interrupt a history refresh after a new revision. Restore connectivity without editing the plan. Confirm reminders return for the correct profile. Check that switching accounts or revoking access clears old alerts.
- Open a recipe, the grocery list and prep sheet. Verify Android print preview and the saved PDF match the visible household and amounts. Cancel a recipe download, retry and reopen the saved JSON.
- Check Privacy policy and Account deletion from the sign-in screen and Account. Use a disposable account for deletion. Confirm that visiting the page alone does not erase anything.

## Packaging and access

[Capacitor](../web/capacitor.config.ts) bundles the React build. [MainActivity](../web/android/app/src/main/java/dev/turntally/mealtally/MainActivity.java) routes same-origin API requests through the WebView's HTTPS stack. The Worker keeps the session cookie HttpOnly. The app uses the existing verification and household endpoints. Its bundled interface works without the browser service worker. A user must still opt in to a read-only household copy for offline viewing.

The [Android App Links declaration](../web/android/app/src/main/AndroidManifest.xml) covers the sign-in callback, invitation page and Kroger callback. The [public association file](https://meal-tally.turntally-family.workers.dev/.well-known/assetlinks.json) must return HTTP 200 and JSON without a redirect. The debug certificate has no public association. Never add a development certificate to the production domain.

The [schedule](../web/src/native/schedule.ts) uses local dates and a fixed instant. The [adapter](../web/src/native/notifications.ts) keeps unchanged alerts, cancels stale ones and schedules inexact local notifications. It sends no meal details, weights, email addresses or household names. Android reminder delivery requires no push server.

## Rebuild

Use Node 24, JDK 21, the Android 37 SDK, Build Tools 37.0.0 and platform tools. Set `JAVA_HOME` and `ANDROID_HOME`. From `web` run the following.

```sh
npm ci
npm run check
npx cap sync android
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
```

On Windows use `gradlew.bat`. Run `:app:connectedDebugAndroidTest` with a connected test device for the packaging checks. Test verified email and cart links using a release signature.

For release builds, supply `MEAL_TALLY_UPLOAD_KEY` as the absolute path of a private PKCS12 keystore with alias `upload`. Supply `MEAL_TALLY_UPLOAD_PASSWORD` privately to Gradle. Set `MEAL_TALLY_VERSION_CODE` to an increasing positive integer, using 7 for 0.5.6. Run `:app:assembleRelease :app:bundleRelease`. Check the APK with `apksigner verify --verbose --print-certs` and the AAB with `jarsigner -verify`. Keep the key and password backed up securely outside the project.

## Google Play Internal Testing

Use the signed AAB for package `dev.turntally.mealtally`. In [Play Console](https://play.google.com/console/) create the internal release, select the tester list and check the signing setup. Compare the **app signing** SHA-256 fingerprint with [assetlinks.json](../web/public/.well-known/assetlinks.json). If Google uses a different signing key, add its public fingerprint alongside the pilot fingerprint and verify the hosted JSON before inviting testers. See [Android App Links](https://developer.android.com/training/app-links/configure-assetlinks) and [Play App Signing](https://developer.android.com/studio/publish/app-signing).

A Play installation signed by a different key cannot replace a sideloaded APK in place. Confirm cloud synchronization and save a private backup before uninstalling. Uninstalling removes local data and reminder preferences. Repeat sign-in, offline delivery and update checks using the Play installation.

## Erasure rollout

Run the [profile preflight](../supabase/checks/profile_erasure_preflight.sql) before **each** of the following upgrades, including when starting from build 3 on migration nine.

- From eight to nine, [profile erasure](../supabase/migrations/20261229054622_profile_erasure.sql) backfills assignments from accepted invitations and active memberships. Each identified profile and its setup draft get a random key. Affected households advance their sync version and keep their saved portions.
- From nine to ten, [profile reservations](../supabase/migrations/20261229181248_profile_reservations.sql) checks accepted invitations, active adults and retained assignments together. It stops on an unbound acceptance, multiple people sharing a slot, an owner occupying an adult's assigned slot, a missing assignment or a missing identity key. A failed check leaves earlier committed migrations in place.

If either check fails, keep writes paused. Have support verify the original records, including earlier restores, profile reassignments and deletions. Never infer identity from a profile letter or discard an assignment to unblock an upgrade.

1. Rehearse the upgrade with synthetic households first. Pause writes, invitations and account deletions, retain a protected recovery point under your retention policy, then run the preflight and pending migrations in order. Keep the pause in place through the matching Worker and web deployment.
2. Once the deployment has propagated, run `npm run check:pilot -- --require-review` from `web` when the reviewer demo is enabled, or `npm run check:pilot` otherwise. Verify the public pages and App Links file before resuming writes. Reload web sessions online. Build 3 can still use the updated endpoints. After the hosted checks pass, verify the signed Android build and its certificate against the public association file before installation.
3. Verify the database with disposable owner, adult and replacement logins. Test current membership and departure before deletion. Reject reversed backup mappings, reassignment of a reserved profile and old cloud restores. Delete the adult, verify surviving journals and frozen portions, then add a new adult profile, invite the replacement and check that the old data stays absent. Verify removal on devices after reconnecting. Repeat both demo roles if enabled.
4. Compare the remaining household's totals and download a fresh backup. The active shopping checks reset because their quantities refer to the old household. Saved weeks keep surviving portions and available check flags. Historical grocery and bag totals are rebuilt from those frozen portions. Historical purchase rounding uses catalog packs because the old weeks did not record custom pack sizes. When the only adult profile disappears, the unlinked owner gets a new example profile to configure.
5. Keep the erasure checks in place during rollback. If needed, pause the pilot and roll forward with a corrected build. Never restore a pre-erasure database into service without reconciling subsequent deletion requests. Manually downloaded files, printouts, disconnected devices, shared free text and provider copies require separate handling. Verify processor and retention practices before submitting Play declarations.

To reproduce the release checks on a low-memory Windows workstation, use `$env:VITEST_MAX_WORKERS = '4'` before `npm run check`. This limits the number of simultaneous browser and database test processes without changing the assertions or timeouts.
