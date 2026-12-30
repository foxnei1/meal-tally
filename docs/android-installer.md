# Publishing the Android installer

[Open the Android page](https://meal-tally.turntally-family.workers.dev/android) or [view the QR code](../web/public/android-qr.svg). The QR code contains only the address. Any visitor can open the page. Downloading the installer requires a verified, signed-in Meal Tally account. The current pilot allows registration, so this is broader than an invitation list. Recipients can copy an APK once they have downloaded it.

[Google Advanced Protection](https://support.google.com/accounts/answer/9764949?hl=en) restricts new installations outside Google Play. Keep protection enabled. If the device blocks the APK, use [Meal Tally in the browser](https://meal-tally.turntally-family.workers.dev/) or test the APK on another eligible phone.

## How it works

- The sign-in form records a fixed return to `/android` when requesting a web email link from this page. The browser must complete sign-in in the same profile. Entering an invitation code at `/android?invite` returns to `/android` without joining a household. Native App Links and account deletion keep their own destinations.
- The website requests `/api/android/release` and `/api/android/download` using the active browser session. The Worker uses the normal session checks before accessing the installer. No household setup is required. Demo and offline sessions cannot download it.
- A [private installer Worker](../web/installer/wrangler.jsonc) holds the signed APK separately from the web build. It has no public route. Its HTTP handler returns 404. The main Worker calls the installer through an internal service binding after authentication. The browser verifies the length and SHA-256 against [release metadata](../web/android-release.json) before saving the file.
- The installer is excluded from the public website, offline cache and native bundle. Do not copy an APK into `public`, `dist` or the repository. The AAB and signing material stay local.

## Publish a new version

1. Increase the Android version name and code. Run the [release checks and signing steps](android-capacitor.md#rebuild) with the existing signing identity. Verify the Android package, certificate, compiled links, web assets, recipe checks and local two-phone replay.
2. Update `web/android-release.json` after signing. Use the final APK byte count, lowercase SHA-256, version, build and user-facing notes. The app gets these details at runtime so the file cannot contain its own digest.
3. From `web`, stage only the verified APK. Set `ANDROID_HOME` to the SDK with Build Tools 37.0.0 and use JDK 21. The release script checks the compiled application ID, build, version, signing certificate, size and digest. Wrangler runs the same check on the staged file before packaging the installer. If any step fails, fix it before continuing.

```powershell
$apk = "$HOME/Documents/Meal-Tally-Android-0.5.8/Meal-Tally-0.5.8.apk"
node.exe scripts/stage-android.mjs $apk
if ($LASTEXITCODE) { throw 'Staging failed' }
npm.cmd run check
if ($LASTEXITCODE) { throw 'Web checks failed' }
npm.cmd run check:worker
if ($LASTEXITCODE) { throw 'Worker checks failed' }
npx.cmd wrangler deploy --config installer/wrangler.jsonc --dry-run
if ($LASTEXITCODE) { throw 'Installer checks failed' }
```

4. Confirm that the installer dry run verifies the intended build and reads exactly one asset. Check the [installer configuration](../web/installer/wrangler.jsonc) for disabled public routes and preview URLs. Deploy that configuration first, then upload and deploy the corresponding main Worker version with its matching web assets. During any gap the installer refuses a mismatched digest. Reload an old page after a release. For rollback, restore the matching installer and website versions together. Returning the site to build 5 leaves phones on their installed version. After rollback, reload an old tab, verify the build 5 download against its [release record](review/android-0.5.4-rollout.md) and check that a phone on a later build can still sync. To fix those phones in place, sign a build with a higher version code using the same key. Uninstalling clears local plans and reminders.
5. Run `npm run check:pilot -- --require-review` with the deployed web build in `dist`. This checks the public page and signed-out responses. With a disposable test login, sign in from the Android page, download the APK and compare its hash with the signed original. Sign out, reopen the page and verify it requires sign-in again. Complete the [phone checks](android-capacitor.md#install-and-sign-in).

New installations and updates are initiated by the user. In-app notices are tracked in [Phase 1](roadmap.md).
