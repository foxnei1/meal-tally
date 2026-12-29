# Meal Tally for Android

The **0.5.0 pilot** uses the same accounts and cloud households as [Meal Tally on the web](https://meal-tally.turntally-family.workers.dev/). It has its own sign-in session, local data and reminder preferences. The [December 28 two-phone pass](web-pilot/hosting.md#4e-pilot-results) was on the hosted web app. Run these checks on both installed apps before accepting the Android release.

## Install and sign in

1. Use **Meal-Tally-0.5.0.apk** on each test phone. The AAB is for Play Console. Use only the signed pilot APK from the release folder. If Android asks, allow the file manager to install this app and turn that permission back off afterward.
2. Open Android **Settings → Apps → Meal Tally → Open by default**. Check that supported links are enabled for `meal-tally.turntally-family.workers.dev`. The menu name varies by phone. If both a web shortcut and the new app are installed, launch the new app from Android Settings the first time.
3. Use a disposable household. Start sign-in in the installed app, then open the newest email link on that phone. Choose Meal Tally if prompted. The first sign-in requires internet access. If an email reader opens an embedded browser, use its external browser option. If a link opens the website and the app stays signed out, check supported links and request a fresh link from the app. Keep links and codes private.
4. Repeat the [phone check](web-pilot/phone-check.md) from the installed app. Test both an invitation and a returning sign-in. Save an Android backup using the file picker. Cancel a second export and confirm it shows a cancellation. Restore only the test backup to the test household.

## Verify reminders

Use **More → Reminders**. Settings apply to the selected adult on this installation. Times use the household time zone. Save the household and check **More → Week** for saved weeks. The app uses the latest matching published week for each date. It skips sample plans, drafts, missing weeks and ambiguous clock changes.

- **Phone A** allows notifications on first enablement. Choose Meal preview and Weigh-in. Set the weekly morning to a future time outside quiet hours. Check the next seven days and last refresh. Tap a reminder and verify the destination.
- **Phone B** denies notifications. Confirm the planner still works, then allow notifications in Android settings and turn a reminder on. The other phone's choices must stay unchanged.
- Set quiet hours across midnight. The start is inclusive and the end is exclusive. Check the Sunday grocery and prep times, then switch adults. The prior adult's scheduled reminders should disappear. Fasting cues default to off. Cooking stays unavailable because the catalog has no verified cooking schedule.
- Keep A offline across an upcoming alert, with the read-only copy enabled. Confirm the alert can arrive without a connection. Change the plan on B, reconnect A and compare the new schedule. Sign out of A and confirm its pending reminders stop. Reopen each app at least once a week to refresh the next seven days.
- Android can delay delivery. Never use a notification to decide whether food is safe. Record the phone models, Android versions, local times and any delay. Keep account identifiers, credentials and backup contents out of reports.
- On the next build, install a higher version code signed with the same key over the first installation. Verify the household, settings and stale reminder cancellation on both phones.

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

For release builds, supply `MEAL_TALLY_UPLOAD_KEY` as the absolute path of a private PKCS12 keystore with alias `upload`. Supply `MEAL_TALLY_UPLOAD_PASSWORD` privately to Gradle. Set `MEAL_TALLY_VERSION_CODE` to an increasing positive integer, starting at 1. Run `:app:assembleRelease :app:bundleRelease`. Check the APK with `apksigner verify --verbose --print-certs` and the AAB with `jarsigner -verify`. Keep the key and password backed up securely outside the project.

## Google Play Internal Testing

Use the signed AAB for package `dev.turntally.mealtally`. In [Play Console](https://play.google.com/console/) create the internal release, select the tester list and check the signing setup. Compare the **app signing** SHA-256 fingerprint with [assetlinks.json](../web/public/.well-known/assetlinks.json). If Google uses a different signing key, add its public fingerprint alongside the pilot fingerprint and verify the hosted JSON before inviting testers. See [Android App Links](https://developer.android.com/training/app-links/configure-assetlinks) and [Play App Signing](https://developer.android.com/studio/publish/app-signing).

A Play installation signed by a different key cannot replace a sideloaded APK in place. Confirm cloud synchronization and save a private backup before uninstalling. Uninstalling removes local data and reminder preferences. Repeat sign-in, offline delivery and update checks using the Play installation.
