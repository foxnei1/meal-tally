# Meal Tally release roadmap

The phases below set the release order. [Milestones 0–6](../meal_tally_technical_specification.md#9-implementation-roadmap) retain their original numbers so prior reviews and test results remain useful. The Android pilot can continue while Google reviews the publisher account question.

## Phase 1 · Direct Android pilot

**Goal** — A household can install and update the signed app from [Meal Tally for Android](https://meal-tally.turntally-family.workers.dev/android) without Play distribution.

- [x] Package the signed Android app, configure App Links and publish the web pilot, privacy page and account deletion page.
- [x] Add a sign-in protected APK download, QR code, release details and install instructions. Verify the packaged file against the release checksum. Demo sessions do not qualify. Anyone with a verified Meal Tally login can download, including people who have yet to set up a household.
- [ ] Run the [device walkthrough](android-capacitor.md#install-and-sign-in) on two phones that permit APK installation, including an in-place update and a fresh installation. Record email and invitation delivery, link handling, reminders after restart, offline recovery, file export, print, access changes and both demo roles.
- [ ] Confirm the Android cart redirect with Kroger before live authorization. Test cancellation, retry and item addition with a disposable cart. Never place an order as part of a test.
- [ ] Let installed pilot builds notify users about a newer signed APK. Compare version codes, allow dismissal and open the signed-in web page for user-controlled installation. Until then, revisit the download page to check for updates.
- [ ] Collect household feedback on installation, cooking, recipe creation and the two most requested cuisines. Capture failed steps without private household records.

**Finish when** both phones can install, update and share a test household, and the remaining device and provider results are recorded. A direct installation cannot validate Play signing.

## Phase 2 · Remaining product work

Complete the outstanding product roadmap before the store launch. Existing features include custom recipes, copy and import, drafts and approval, family ratings, suggested swaps, meal limits, saved weeks, household sync and read-only offline viewing. Build on those features. Keep current plans and logged meals unchanged unless the user explicitly accepts an edit.

| Order | Work | Acceptance check |
| --- | --- | --- |
| 2.1 | **Kitchen validation and recipe quality.** Use [directions 1.3.3](review/kitchen-directions-1.3.md) and the [trial kit](recipe-expansion/START-HERE.txt). Finish the original household week with a swap and a solo dinner. Check ingredient purchases, yields, small snacks, unequal plates, dressing, timing, available burners and subgram spices. | Reconcile all purchases and prep bags to measured portions. Compare the app, printed recipes and offline booklet. Record which methods worked in a real kitchen and revise those that did not. |
| 2.2 | **Custom recipes and imports.** Make **Add your own** easy to find in Recipes and from Swaps. Offer writing, copying a dish, pasting or uploading a file, and using an existing AI chat. Return to the original meal after saving. | A cook can create a dish without coaching. Unknown ingredients retain the original line. Drafts stay out of planning. Approval leaves the saved menu alone. |
| 2.3 | **ChatGPT, Gemini, Claude and other chats.** Add editable prompts to create a recipe or format an existing one. Copy the prompt into a user's own chat and paste the result back. Support Android shared text and explain how to handle a shared URL. | Keep names, goals, weight logs and the rest of the household out of prompts. No provider passwords or keys. Review quantities, yields, allergens and preparation state before approval. Nutrition comes from verified food records. |
| 2.4 | **Ingredient coverage and versioning.** Address common missing ingredients such as lime juice. Add reviewed, versioned household ingredients with source or label, units, edible weights, prep state, purchase yield and exclusions. | Changing an ingredient creates a new version. Existing recipes, plates, saved weeks, intake, shopping, exports and restores retain their original values. Verify old and new catalogs across both phones. |
| 2.5 | **Cuisine filters and more recipes.** Add multi-cuisine tags, **All cuisines** and filters in Browse and Swaps. Start with eight dishes across two feedback-selected cuisines, then expand toward six additional cuisines and 24 new dishes in total, taking the library from 48 to 72. Revisit Mediterranean snack options and regional ingredients. | For each cuisine test a first meal, a snack and two dinners. Review regional fit, photography, exclusions, adjustable portions, shopping and kitchen directions. Keep untagged recipes discoverable. The counts are planning targets. |
| 2.6 | **Menus and performance.** Add optional cuisine preferences to weekly planning. Measure actual variety alongside family ratings and recent repeats. Benchmark generation and memory on both phones with the larger catalog and household recipes. | Explain when a preferred cuisine cannot fit. Preserve dietary exclusions, meal caps, nutrition tolerances and the explicit acceptance of shortfalls. Compare Python and web results and retain representative failure cases. |
| 2.7 | **Remaining Android and household work.** Review cooking schedules and evidence for the sixth reminder category. Design household ownership transfer, including owner departure, consent, reassignment and preserved history. Review which records need separate database tables as usage grows. | Unsupported cooking timers stay off. Test verified schedules against changed plans, quiet hours, offline use and missed alerts. Confirm transfer keeps one owner and preserves access, backup mappings and deletion rules. |

**Decisions to make in Phase 2.** Evaluate pantry inventory, cost optimization beyond existing price and budget tools, remote push, further database normalization and optional chat connectors. A connector would submit a draft only. In-app model generation would require a separate provider, privacy and billing decision. Record a decision on each proposal before Phase 3. These are exploratory ideas, without a commitment to build each one.

**Finish when** the planned product work has passed the household trials, catalog upgrade and restore checks, [reference fixtures](fixtures/README.md), [targeted fuzz tests](fuzzing.md) and an installed-app regression pass. Track any deliberately deferred work explicitly.

## Phase 3 · Google Play

1. Confirm the publisher account type with Google and complete registration and identity verification. Finish the [Play worksheet](google-play.md), store graphics and screenshots, review access, support arrangements, content rating, Health apps declaration, privacy and deletion checks, processor retention and Data Safety answers.
2. Prepare the current signed AAB and configure Play App Signing. Add the Play certificate fingerprint alongside the pilot fingerprint on the website. Verify the association before distributing an internal test link.
3. Install through Play on both phones. Recheck App Links, sign-in, both demo roles, reminders, file handling, updates and recovery. Plan a backup before switching signing identities.
4. Complete any required closed test, apply for production access where applicable, submit for review and roll out in stages. Monitor installation, sign-in, synchronization and support reports.
