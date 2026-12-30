# Build 7 · External review follow-up

The independent review of [build 6](android-installer-and-kitchen-brief.md) cleared the website and private installer. It found three low-severity recipe issues and no release blockers. The reviewed build 6 archive and signed files remain unchanged. Android **0.5.6 (7)** is a new local review candidate. The [deployed build 5](android-0.5.4-rollout.md) remains available to signed-in users. No schema changes or Google Play upload are part of this follow-up.

## Verify the corrections

| Finding | Build 7 change | Recheck |
| --- | --- | --- |
| Sirloin tagliata lacked a reheating pan | The recipe lists a covered saucepan. | Every recipe that mentions reheating lists a saucepan or skillet. |
| The shared kit omitted the thermometer | A food thermometer appears in the kit, including the booklet preparation guide. | Compare the app, offline HTML, printed recipes and page 2 of the booklet. |
| Nine shared sautés could suggest combining uneven portions | The numbered instructions restrict shared pans to equal portions with 1 tsp of oil per diner. A separate serving uses 1 tsp or the smaller amount listed. | Try 150 g pepper with 1 tsp oil next to a quarter serving of 37.5 g with 0.5 tsp. Cook them separately. Repeat for a double alongside a single. With equal vegetables and 1 versus 4 tsp, share 1 tsp each and finish the second plate with its remaining 3 tsp. |

The basil toast starts by reheating leftover lentils in a separate pan. Citrus salmon places the fish and its quantity in the weighing step. The age-specific note covers whole olives, dried dates and thick tahini. These changes use [draft directions 1.3.1](kitchen-directions-1.3.md). Catalog `m1a.2`, ingredient quantities, nutrition calculations and purchase yields remain unchanged.

The installer page now offers a browser option when [Google Advanced Protection](https://support.google.com/accounts/answer/9764949?hl=en) blocks an APK. Keep protection enabled. Record a device restriction separately from a transfer or file verification failure. The [rollback guide](../android-installer.md) distinguishes reverting the website from updating an installed app.

## Verification

- Passed 196 Python tests and 39 golden fixtures. The original simulator still reports zero blockers, 17 high, 32 medium and 57 low flags. See [the reconciliation](kitchen-directions-1.3.md#simulator-results) for what those flags measure.
- Passed lint, type checks, 374 web tests, production build, hosting checks, 4,250 fuzz cases with seed `20261229` and both Worker dry runs.
- Matched the 26-page booklet to all 48 methods and equipment lists. All 447 offline previews and 144 app printouts for two to four diners fit a Letter sheet in headless Chrome.
- Checked the APK signature, alignment, compiled manifest, App Links, bundletool validation and all 494 signed AAB payload entries. The APK and AAB contain the same 126 web files. Jarsigner reports the local self-signed certificate, missing timestamp, file attributes and streaming entry order. The verifying JarFile check matched the public pilot certificate.
- The local replay passed 19 scenarios and seven probes, including an unlinked synthetic login, rejection of an incorrect file of the same size, download of the verified APK and sign-out.

## Remaining checks

Use the [pilot walkthrough](../android-capacitor.md) on eligible hardware after approval. Test real mail, supported links, install and upgrade, notifications, native file handling and print. The local replay uses simulated accounts and services. Keep live Kroger authorization on hold until the Android redirect is registered. Physical kitchen trials are still needed for the small oat portions, low-oil potato trays, yields and timing.

## Local package identity

| File | SHA-256 |
| --- | --- |
| Meal-Tally-0.5.6.apk | `79fbba6379b2c21c1cff88b663b05f651de54414c0476795628b823ccbf027c4` |
| Meal-Tally-0.5.6.aab | `1dd84c27c8486977eb47798a5a64226b7b68b4239c9d3f0eca51f3f3f27594e7` |
