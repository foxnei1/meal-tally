# Independent review of Meal Tally 0.5.5 · Android build 6

Review the local candidate against `89befd56a7998a4ebe8122bbcfaa9758d17398f4` (build 4). Include untracked source files. The [build 5 rollout](android-0.5.4-rollout.md) describes the live site. **Build 6 is local only.** No database migration is part of this release. Give separate recommendations for the website and private installer, the signed Android pilot, and the recipe directions.

Work in a disposable copy. Use synthetic accounts and local test services. Keep the main checkout and deployed pilot unchanged. Leave the signing key and provider credentials untouched. Skip the live pilot comparison because it expects the candidate to be deployed. No messages, purchases, uploads or account changes are needed.

## First pass · Website and Android

1. Start at the sign-in page and in **Account** with an unsaved planner edit. Follow **Get the Android app**. Compare desktop and narrow phone widths. Decode the QR and check that it opens the same sign-in page. Confirm the native app and reviewer demo have no installer entry.
2. Follow existing-user sign-in, self-registration and **Have an invitation code?**. Check successful and interrupted email callbacks, retry and expiration. Confirm invitation redemption allows the download without joining a household, changing a plan or losing the option to review sharing. Test **Account → Privacy policy → Open planner** from the installer and from an edited plan.
3. Check signed-out, signed-in, unlinked and signed-out-again states. Exercise installation with a valid file, a truncated file, a same-size incorrect file, an interrupted transfer and a release change between page load and download. Check the file name, hash and recovery message. Verify the private service is absent from public assets and the offline shell. See [installer publishing notes](../android-installer.md).
4. Compare the APK, AAB, distributed web assets and Android manifest. Verify the certificate against the public App Links file. In a scratch copy try incorrect build and version labels with unchanged bytes, a stale staged APK and an extra installer asset. Inspect the release order and rollback instructions. Review the [pilot guide](../android-capacitor.md) for fresh installs, build 1 callback handling and linked profile continuity. Review the [three phases](../roadmap.md) for missing work or dependencies.

## Second pass · Kitchen and recipe library

1. Read the [original review](mediterranean-kitchen-simulation-review.md) and [directions follow-up](kitchen-directions-1.3.md). Trace all 48 recipes from the catalog and directions through the app, printed recipe, offline HTML and booklet. Compare ingredient IDs, serving weights, nutrition and purchase yields against the baseline. Confirm saved plans, backups and copied recipes still work.
2. Check raw and cooked weights, grain batches, equipment, cooking order, heating and chilling, egg and seafood guidance. Trace the dressing in salmon potato salad, the sauce in stuffed peppers, pita warming, chilled grain bowls and refrigerated oats. Compare high-stakes guidance with the cited sources.
3. Try equal and unequal plates, two servings for one person, and quarter- and half-size family estimates. Include 1 versus 4 tsp oil, half an egg, 0.25 g seasoning, partial pita, 8.75 g oats, a child aged 1–2 or 3–5, and a five-person printout. Check that the cook can tell when to split or separate pans. Look for omitted quantities, awkward page breaks and inconsistent instructions.
4. Rerun the unchanged simulator. Trace its remaining flags to what a cook actually sees. Distinguish missing instructions, rules that only inspect ingredient IDs, and cases requiring physical trials.

## Local evidence and handoff

The review folder on this machine is `Documents/Meal-Tally-Android-0.5.5` under the current user. It contains the signed packages, digests, exact source snapshot, extracted web files, local replay and setup instructions. Start with its `README.md`. The working tree includes two supplied review inputs, `kitchen_simulator.py` and `mediterranean-kitchen-simulation-review.md`. Treat them as the original baseline.

The internal run passed 374 web tests, 195 Python tests, 39 golden fixtures, 4,250 fuzz cases, Worker dry runs, APK alignment and signature checks, bundletool validation and comparison of 126 shared web files. Jarsigner reported the self-signed chain, absent timestamp, file attributes and streaming entry order. Check the 494 non-metadata AAB entries via a verifying JarFile as well. No Play upload was performed.

Lead with confirmed issues in severity order. Include a source location, reproducible steps, observed and expected behavior, likely impact and a regression test for each. State what ran, what remains unverified and which decisions depend on a physical phone, kitchen or provider. Explicitly say if a pass found no defects.
