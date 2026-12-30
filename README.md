# Meal Tally

**Selected design · [Cove](docs/design/README.md)** · [Interactive studies](docs/design/meal-tally.html) · [Screen comparison PDF](docs/design/design-studies.pdf)

[15-minute phone check](docs/web-pilot/phone-check.md) · [Fillable checklist](docs/web-pilot/phone-check.pdf) · [Full walkthrough](docs/web-pilot/two-phone-testing.md) · [4D results](docs/stabilization.md) · [Review of Milestones 0–4](docs/milestone-review.md) · [Targeted testing](docs/fuzzing.md)

## [Release roadmap](docs/roadmap.md)

1. **Direct Android pilot.** [Get the Android app](https://meal-tally.turntally-family.workers.dev/android) in your phone’s browser. Sign in with a Meal Tally account, download the signed APK and open it to install or update. The app signs in separately.
2. **Remaining product work.** Test recipes in the kitchen, expand cuisines and ingredients, improve custom recipes and AI-assisted drafts, and finish the remaining household and Android features.
3. **Google Play.** Complete publisher verification, Play signing, testing and store release.

## Milestone 5 · Android pilot

The [Google Play worksheet](docs/google-play.md) covers store copy, disclosures and remaining submission checks. The [Android guide](docs/android-capacitor.md) covers installation, verified sign-in links, device reminders, backups and Google Play Internal Testing. Test the signed APK on both phones. The hosted app and installed app have separate sessions and device settings.

## Milestone 4E · Accounts and households

[Open Meal Tally](https://meal-tally.turntally-family.workers.dev/) and choose **Create account** or sign in with your existing email. Open the one-time link in the same browser. [Desktop](docs/web-pilot/hosted-sign-in.png) · [Phone](docs/web-pilot/hosted-sign-in-phone.png) · [Sign-in help](docs/web-pilot/hosting.md)

The [local app](http://127.0.0.1:5173/) still opens without an account. After email verification on the hosted app, choose **Create my household** for a private sample plan or review a pending invitation. Each account belongs to at most one household. The [account guide](docs/web-pilot/hosting.md#registration-and-account-management) covers joining, leaving, backups and deletion.

## Milestone 4D · Stabilization

Cloud restore now asks the owner to match linked people and invitations to the adults in the file. Conflict downloads fetch saved weeks before exporting. Existing files named `unsaved-meal-tally-…` can omit history. Keep those files for reference and use **Backups → Download backup** for a full copy.

The planner retries alternate dishes when individually acceptable days miss the weekly target. [Read the results and remaining phone checks](docs/stabilization.md).

## Milestone 4C · Family favorites and suggested swaps

Open **Week → Regenerate meal plan**. Leave **Use diner ratings** on and generate a week or rotation. Each meal uses the votes of the people eating it. The planner makes room for new dishes and spaces out favorites.

In **Why these meals?**, pick a date to see the diners and their ratings. Choose **Swaps** to try another dish in the preview. Saving applies the swap to that date. Discarding the preview leaves your plan unchanged.

[How the planner chooses](web/README.md#family-favorites-and-variety) · [Weekly preview](docs/web-pilot/rated-menu.png) · [Phone swaps](docs/web-pilot/recommended-swaps-phone.png) · [Recipe suggestions](docs/web-pilot/smart-swaps.png)

## Milestone 4B.1 · Meal limits and optional refeed

In **Household → your adult profile**, turn on **Meal limits** for editable starting values of 1,000 kcal per meal and 500 per snack. Under **Usual schedule**, turn **Refeed day** on or off separately from the full fast, feast and daily eating window. Use **Schedule** for a one-week exception. Existing profiles keep their saved choices.

An optional **Refeed breakfast** adds a personal fourth meal at a chosen time. The original three meals keep their timing. Review shows the planned fasting gap, calorie goal and actual intake planned for each person. [How the settings work](web/README.md#meal-limits-and-refeed-breakfast) · [Phone limits](docs/web-pilot/meal-limits-phone.png) · [Breakfast settings](docs/web-pilot/refeed-options-phone.png) · [Four meals](docs/web-pilot/breakfast-day-phone.png)

## Milestones 4A and 4B · Household recipes and ratings

Open **Recipes** to add a dish, make a copy of a starter recipe, or choose **Import recipe → Use an example**. Review the ingredients, yield, portions and instructions before approving it. Approval makes the recipe available for future menus and swaps. Existing meals keep their original version.

Open a dish and choose **Rate for** to give it one to five stars, including on a child's behalf. **Everyone’s ratings** shows each person's response. Only submitted ratings count toward the family average. New menu previews can use those preferences. Changing a rating leaves the saved plan in place.

[Recipe guide](web/README.md#household-recipes-and-ratings) · [Editor](docs/web-pilot/recipe-edit.png) · [Phone review](docs/web-pilot/recipe-review.png) · [Family ratings](docs/web-pilot/family-stars.png)

## Milestones 3C and 3D · Offline viewing and plan history

On each trusted device, open **Sync settings** in the cloud plan and select **Keep a read-only copy on this device**. Wait for **Ready offline**. Reopen the app in the same browser to see the last confirmed meals, recipes, grocery checks and prep bags without a connection. [How offline access works](docs/web-pilot/hosting.md#offline-viewing)

Choose **Week → Plan history** to keep your current plan and browse saved versions. For a confirmed **As planned** check-in, open **Progress → View original portions** to see what was on the plate at the time. [History and progress](web/README.md#plan-history)

[Offline setup](docs/web-pilot/offline-enable.png) · [Meals](docs/web-pilot/offline-meals.png) · [Groceries](docs/web-pilot/offline-groceries.png) · [Prep](docs/web-pilot/offline-prep.png) · [Saved week](docs/web-pilot/week-history.png)

## Milestone 3B · Household access

In the cloud plan, choose **Sync settings → Household access**. Link your own starting profile, then **Invite an adult** to an unclaimed adult plan. The invitation email includes a one-time code. Each adult can shop and sign in independently. All adults with access share planning and progress data.

[Invite an adult](docs/web-pilot/invite-adult.png) · [Pending invitations](docs/web-pilot/invite-pending.png) · [How joining works](docs/web-pilot/hosting.md#household-access) · [Roadmap and family preferences](meal_tally_technical_specification.md#milestone-4-progress)

## Milestone 3A · Sync devices

On the first device, select **Sync devices → Start with sample**. On the other device, sign in to the same account and choose **Sync devices → Open cloud plan**. Try checking off different groceries. Each open device listens for changes and fetches the latest confirmed list.

Use **Review browser plan** to review a saved hosted copy before uploading it. For a plan saved at the local address, use **Backups** to download it there, then review it in the connected app before replacing the cloud plan. Your original stays on its device. See [sync, conflicts and recovery](docs/web-pilot/hosting.md#sync-devices).

## Kroger cart

Open **Groceries → Review Kroger cart** to select pickup or delivery, skip pantry items and adjust package counts. Connect your Kroger account, review the final list and choose **Add to Kroger cart**. Checkout happens on Kroger. See the [cart walkthrough](web/README.md#review-a-kroger-cart) and [sign-in setup](supabase/README.md#kroger-cart-setup).

Simulated previews · [Desktop](docs/web-pilot/kroger-cart.png) · [Phone](docs/web-pilot/kroger-cart-phone.png) · [Confirm items](docs/web-pilot/kroger-confirm.png)

Use **Groceries → Compare with Kroger** to [check quantities and savings](web/README.md#compare-with-kroger) without sending another cart. Preview the comparison on [desktop](docs/web-pilot/cart-audit.png) or [phone](docs/web-pilot/cart-audit-phone.png).

## Grocery prices and weekly budgets

[Weekly estimate](docs/web-pilot/prices.png) · [Phone](docs/web-pilot/prices-phone.png) · [Enter a package price](docs/web-pilot/manual-price.png)

Open **Groceries → Store & budget** to set a weekly limit or change it for one week. Use **Price** beside an ingredient to price whole packages or a measured amount. The shopping list shows how many prices are known and how much of the budget remains. A meal swap previews the change in the cost of priced items.

Manual pricing works immediately. The local pilot uses a [private Supabase function](supabase/README.md) for [Kroger store selection, product matching and price refresh](web/README.md#connect-kroger). These previews use simulated Kroger responses for [store selection](docs/web-pilot/store-setup.png), [product search](docs/web-pilot/price-match.png) and [phone search](docs/web-pilot/price-match-phone.png).

## Household backups

[Download a backup](docs/web-pilot/backups.png) · [Phone](docs/web-pilot/backups-phone.png) · [Review a restore](docs/web-pilot/restore.png) · [Phone preview](docs/web-pilot/restore-phone.png)

Open **Backups** or **More → Backups** on a phone. **Download backup** saves the household, meal choices, weekly schedules, prep preferences, grocery checks, progress history and any saved setup draft. Keep the JSON file private. It contains unencrypted personal data.

To move a plan, open **Choose backup** in the destination browser. Check the names and counts in the preview before replacing the household. Download the destination household first if you want to keep it. The [backup guide](web/README.md#back-up-or-restore-a-household) covers validation, cancellation and recovery.

## Regenerate a meal plan

After editing your household, open **Review**. If meals conflict, use **Find matching menus** to try other dishes from the full library. For an existing plan, choose **Week → Regenerate meal plan** to recalculate portions, change a week or replace the repeating rotation. [Review the options](web/README.md#regenerate-a-meal-plan) before saving.

[Phone controls](docs/web-pilot/regenerate-select.png) · [Second servings in the preview](docs/web-pilot/regenerate-preview.png) · [Fast day in Week](docs/web-pilot/regenerate-week.png)

## Recipes and meal swaps

[Recipe library](docs/web-pilot/recipes.png) · [Phone](docs/web-pilot/recipes-phone.png) · [Swap a meal](docs/web-pilot/swaps.png) · [Review a swap](docs/web-pilot/swap-review.png) · [Print a scheduled recipe](docs/web-pilot/greek-chicken-scheduled.pdf)

Open **Recipes** to browse 48 starter dishes and your household recipes or search by ingredient. Select **Swap meal** from a planned dish to compare portions, weekly targets, purchases and prep bags. The change applies to the selected date. Reopen the meal to restore its place in the rotation.

In the [sample dinner swap](web/README.md#browse-recipes-and-swap-a-meal), changing Wednesday’s salmon to Greek chicken for both adults raises the weekly chicken purchase from 52 to 68 oz. Both adults still meet their weekly targets.

## Weekly groceries and meal prep

[Grocery list](docs/web-pilot/groceries.png) · [Phone](docs/web-pilot/grocery-phone.png) · [Family contributions](docs/web-pilot/grocery-shares.png) · [Prep sheet](docs/web-pilot/meal-prep.png) · [Dinner label](docs/web-pilot/bag-phone.png)

Open **Groceries** for this week or either of the next two weeks. Check off purchases by aisle, search the list, see each diner’s share and copy or print the full list. Open **Prep** for the same week to compare shared and individual bags, see cooked grain totals and print dinner labels. A preview leaves the grocery list unchanged until you save it.

In the six-person example, the [shopping list](docs/web-pilot/family-groceries.pdf) calls for 116 oz of chicken. The [prep sheet and labels](docs/web-pilot/family-prep.pdf) account for 115 oz in raw bags. The extra ounce comes from purchase rounding. See the [kitchen walkthrough](web/README.md#shop-and-prep-for-the-week).

## Adult goals and daily progress

[Choose a goal](docs/web-pilot/goals.png) · [Progress](docs/web-pilot/progress.png) · [Phone](docs/web-pilot/progress-phone.png) · [Daily check-in](docs/web-pilot/check-in.png) · [Review a change](docs/web-pilot/calorie-review.png)

Choose **Lose**, **Maintain**, **Gain** or **Custom** for each adult plan. Set an optional target weight and a weekly rate for loss or gain. Save the household, open **Progress** and select an adult to log weight, confirm intake or correct an earlier entry. The chart shows individual readings and a seven-day moving average.

The [calorie review](web/README.md#track-progress-for-an-adult) uses three weeks of confirmed intake and weekly weights. A suggested change needs explicit approval and starts the following Sunday. Saved history and the current week stay intact. Anyone using this browser profile can see the household’s records.

## Milestone 2B · Household profiles and family portions

[Setup guide](web/README.md) · [Household](docs/web-pilot/household.png) · [Adult profile](docs/web-pilot/profile.png) · [Review](docs/web-pilot/review.png) · [Phone](docs/web-pilot/review-phone.png) · [Saved plan](docs/web-pilot/saved-plan.png)

[Family setup](docs/web-pilot/family-setup.png) · [Child servings](docs/web-pilot/child-serving.png) · [Family review](docs/web-pilot/family-review.png) · [Dinner for six](docs/web-pilot/family.png) · [Dinner on a phone](docs/web-pilot/family-phone.png)

Open **Set up household** and find **Who’s eating?** Keep at least one adult plan. Add a plan for each adult who measures portions, with individual targets, exclusions and schedules. Add family adults and children for the meals they share. Choose how much extra to cook for each of them. Review all three weeks before saving. You can save a draft and keep using the current plan while you resolve a conflict.

Open a shared recipe to see the full batch, the amount for the family bowl and the amount to set aside for each measured plate. The [family guide](web/README.md#cook-one-dinner-for-the-family) walks through an example with Greek chicken.

**Browser-only plans are saved in this browser profile.** Everyone using it can see the household’s details. Use the same browser and app address to reopen them. Download a backup before clearing site data or changing devices.

## Milestone 2A · Cove web pilot

[Run the app](web/README.md) · [Desktop](docs/web-pilot/desktop.png) · [Phone](docs/web-pilot/phone.png) · [Next 14 days](docs/web-pilot/upcoming.png) · [Week](docs/web-pilot/week.png) · [Schedule](docs/web-pilot/schedule.png)

The React app starts with two sample adults. Open **Today** to compare portions and read a recipe. **Next 14 days** shows every meal and time from tomorrow onward. **Week** lets you browse the current week and both following weeks. In **Schedule**, change an adult's daily 18:6 window, fast, refeed or feast for the selected week. From a fresh checkout with Node 24, run `npm ci` followed by `npm run dev` inside `web/`.

The three sample menus rotate on Sundays in the household time zone, initially Chicago. Together they feature all [48 illustrated recipes](docs/web-pilot/photography.md). The TypeScript engine reproduces all 39 golden examples. Its stress test also checks all 450 household outcomes and 540 individual results against the 1C ledgers.

## Milestone 1D · Golden test fixtures

[One-page household walkthrough](docs/fixtures/household-checks.pdf) · [Examples and replay instructions](docs/fixtures/README.md) · [Fixture manifest](reference/python/tests/fixtures/manifest.json)

The Python reference now supplies **39 examples** for the TypeScript pilot. They cover all 48 recipes across 23 household weeks, plus eight target previews and eight intake histories. Each JSON file pairs fictional inputs with the exact result the app should produce. The tests independently recalculate portions, nutrients, prep bags and shopping from the exported quantities.

In the original week, shifting B's dinner to 8 PM splits seven bags into thirteen. Swapping Wednesday's salmon for Greek chicken changes the chicken purchase from 52 oz to 60 oz if only B switches or 68 oz if both switch. Each version keeps A at 11,900 kcal and B at 15,400 kcal.

Run `.\.venv\Scripts\python.exe reference\python\golden.py --check` for a read-only comparison or `.\.venv\Scripts\python.exe -m pytest -q` for the full reference and stress tests.

## Daily 18:6

[Try Schedule in the offline preview](docs/design/meal-tally.html#schedule) · [View the Cove screen](docs/design/cove-schedule.png) · [Timing rules](reference/python/meal_schedule.py)

Each sample adult has **Daily 18:6** on. The default window is noon–6 PM on every eating day, including refeed and feast days unless the adult adds a refeed breakfast. A full fast skips all meals. In the example, A's window closes Sunday at 6 PM and the next meal is Tuesday at noon, a 42-hour planned gap. B still eats Monday. The preview remembers each adult's switch and start time until reset or reload.

For a local week, set `time_zone` to the household's IANA zone and `week_start` to a Sunday. Set each member's `daily_18_6` to `true` or `false`. Older profiles without this field keep flexible timing. The optional `window_start` uses local `HH:MM` and defaults to `12:00`. Windows must end by midnight. The sample meal times move with the window, with defaults at opening, three hours later and five and a half hours later. Explicit `first_meal_time`, `snack_time` and `dinner_time` must be ordered and within the active window. Different dinner times split shared bags. At a week boundary, the preview assumes the same recurring hours on the adjacent day.

## Milestone 1C · Stress results

[One-page summary](docs/stress/stress-summary.pdf) · [Findings and replay instructions](docs/nutrition-stress-test.md) · [Household results](docs/stress/coverage.csv)

The 120 fictional solo profiles and 30 mismatched pairs each tried all three menus. At least one preset week met strict targets for 38 households. Allowing multiple meal changes across all 48 recipes brought that to 100. Five more needed explicit review and 45 could not fit the portion limits. These deliberately extreme cases test library coverage. The search kept both adults' schedules, goals and tolerances unchanged.

## Recipes and serving instructions

[Open the Cove library](docs/library/meal-library.html) · [Print the recipe booklet](docs/library/recipes.pdf)

Choose a dish and select **How to make it**. For a planned dinner, use **Three weeks**, choose the week and dish, then **Print recipe**. The single sheet uses the displayed portions. For example, **Week 2 → Sunday → Lentil and feta stuffed peppers** gives A and B separate quantities of lentils, quinoa and feta. Keep the two fillings separate and serve any extra beside the peppers. The 26-page booklet uses one base serving per dish and the same numbers as the weekly guide.

These 48 methods are kitchen drafts. Each [recipe](reference/python/recipes.json) references its meal version. Each ingredient appears in the step where it is first used. The library checks that every item is accounted for, including oil. Water and optional salt and black pepper are outside the measured ingredient list and nutrition totals. The step amounts come from the selected portion. Follow the [component prep notes](docs/review/kitchen-directions-1.3.md) to cook raw proteins, grains and legumes, then weigh the listed cooked servings. The shopping list records raw weights for bags. No bag schedules or timers have been verified. Refer to [FDA safe handling](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling), [FDA egg guidance](https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety) and the [FoodSafety.gov thermometer chart](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures) for doneness and reheating.

## Milestone 1B · Personal energy targets

[One-page comparison](docs/energy/energy-preview.pdf) · [Fictional profiles](reference/python/personalized_week.json) · [Energy calculations](reference/python/energy.py) · [Reference tests](reference/python/tests/test_energy.py)

The Python reference uses the week 1 menu with two new fictional profiles. A sets a seven-day average of 1,700 kcal and a direct protein floor. B selects a loss rate and supplies a goal weight and grams of protein per pound. The example uses Sunday 2026-12-13. Both profiles have a Tuesday refeed and Saturday feast. Only A has a Monday fast. The solver meets each daily target exactly for this example, including weekly totals of 11,900 and 15,426 kcal. The three original library weeks retain their approved inputs and portions.

Run the target preview, full calculation and example report from the project directory.

```powershell
.\.venv\Scripts\python.exe reference\python\meal_engine.py reference\python\personalized_week.json --targets-only
.\.venv\Scripts\python.exe reference\python\meal_engine.py reference\python\personalized_week.json
.\.venv\Scripts\python.exe docs\energy\build.py
```

For a private run, copy the example to `week.local.json` and use that path with the first two commands. The PDF generator only reads the fictional fixture. Local files are unencrypted. The app's profile editor comes later.

* Set `week_start` to a Sunday. For each adult, `biometrics` requires an equation (`female` or `male`), age in years, one of `weight_lb` and `weight_kg`, one of `height_in` and `height_cm`, and an activity factor of 1.2, 1.375, 1.55 or 1.725. Omit `tdee` for these profiles.
* Set `goal_mode` to `manual_average` with `average`, or `loss_rate` with `loss_lb_per_week`. Only the active goal is used. The estimate uses the [Mifflin–St Jeor equation](https://pubmed.ncbi.nlm.nih.gov/2305711/) and the assumptions in §4.1. [NIDDK explains the limits of the linear weight-change approximation](https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/nih-body-weight-planner). These are planning examples, not predictions of an individual's results.
* Set `protein` to grams or to an object containing `goal_weight_lb` and `grams_per_lb`. Omitted `fiber` defaults to 25 g. The optional `feast_kcal` applies only with an active feast. Fast and feast are independent weekday choices for each person, with `null` meaning off. The daily eating window affects timing only.
* The calculation uses exact rational values until rounding the weekly budget and distributing whole kcal. It checks both adults' inputs before searching. Each result retains target warnings even if portions are infeasible. Successful previews also check resolved daily totals and weekly averages. Warnings include the member, stage, dates, value, threshold and units. Numerical success gives no clinical assurance. The older supplied-TDEE examples lack the inputs for biometric warning checks.

## Milestone 1A · Mediterranean meal library

[Browse 48 meals offline](docs/library/meal-library.html) · [Print the 14-page meal guide](docs/library/meal-guide.pdf) · [Review all 315 swaps](docs/library/swaps.csv)

The [catalog](reference/python/catalog.json) now has 54 ingredients, 15 first meals, 12 snacks and 21 dinners. Every meal appears in at least one of the three sample weeks. Each week uses the same fictional profiles and meets the strict calorie, protein and fiber tolerances. The household eats a different dinner each night for 21 days.

| Week | Weekly kcal, A / B | Shopping items | Raw bags | Cooking and shopping records |
| --- | --- | ---: | ---: | --- |
| 1 · Original menu | 11,900 / 15,400 | 30 | 7 | [Original packet](docs/milestone-0/week-for-two.pdf) |
| 2 · Pasta and mezze | 11,900 / 15,399 | 42 | 4 | [Portions](docs/library/week-2/portions.csv) · [Shopping](docs/library/week-2/shopping.csv) · [Bags](docs/library/week-2/bags.csv) · [Days](docs/library/week-2/days.csv) |
| 3 · Bulgur and citrus | 11,900 / 15,401 | 39 | 6 | [Portions](docs/library/week-3/portions.csv) · [Shopping](docs/library/week-3/shopping.csv) · [Bags](docs/library/week-3/bags.csv) · [Days](docs/library/week-3/days.csv) |

### Try a swap

Open **Library**, choose **Dinners**, select **Swap · Wednesday**, then pick **Greek chicken**. The detail panel shows each person's new portion and the resulting changes to the week's purchases. The day selector tests each alternative as a single replacement in week 1. **Three weeks** shows the solved menus, portions and shopping lists for all three weeks. This is an offline review tool. It does not save selections or combine multiple edits.

Of 315 replacements, 269 fit the strict targets, 9 require review and 37 have no feasible portions. All 48 meals have at least one strict swap. Saturday's higher targets rule out 29 of its 45 candidates, so filter by day before relying on a swap. The tag filter hides listed ingredients from the browser. It does not certify a recipe against allergens or change the household's saved exclusions.

The catalog uses tiers A and B for everyday and hearty first meals, C for snacks and D for dinners. Tiers help filter by meal type. The engine still checks actual portion limits, exclusions and the whole week. Meal cards show base quantities. Adult A and B columns show the scaled amounts. Bread uses 32 g per slice, tuna uses drained grams, and bulk pasta and bulgur use cooked grams.

### Reproduce the library

The [extra menus](reference/python/rotations.json) inherit the schedule and targets in [example_week.json](reference/python/example_week.json). The first command previews one slot. The second checks all 315 single replacements and rebuilds the PDF, HTML and audit files.

```powershell
.\.venv\Scripts\python.exe reference\python\meal_library.py Wednesday dinner
.\.venv\Scripts\python.exe docs\library\build.py
```

Use `--tier A` with a first meal, `--rotation 2` for the second week, or `--week week.local.json` for a private input.

## Milestone 0 · One week for two

[Open the six-page sample week](docs/milestone-0/week-for-two.pdf) · [Read the technical specification](meal_tally_technical_specification.md)

The menu and targets in the walkthrough were reviewed and accepted as a starting point. The sample uses fictional adults and manual targets from §4.9. Fast and feast days are now optional and independently configurable for each person.

| Check | Result |
| --- | --- |
| Synthetic reference week | 79 oz cooked. Seven shared-mode bags need 99 oz raw, or 100 oz purchased. Thirteen individual bags need 102 oz raw, or 104 oz purchased. |
| Failure behavior | A 4½ oz Sunday cap produces an approximate plan. A 4 oz cap produces an infeasible plan with a protein-limit explanation and no shopping list. |
| Mediterranean sample | 14 templates and 30 ingredients. A totals 11,900 kcal and B totals 15,400 kcal. All 13 eating days meet their protein and fiber floors. |
| Bag reconciliation | 87.5 oz cooked across both adults, 111 oz raw across seven bags, 120 oz purchased in the assumed store increments. |
| Solo dinner | A has no Monday meals. B still gets the selected pepper sirloin dinner with a 9.5 oz raw bag and 7.5 oz cooked target. |
| Shared swap | Replacing Wednesday salmon with Greek chicken increases the chicken purchase from 52 to 68 oz. B's snack gains 5 g of walnuts. The other six days stay fixed. |

### Household walkthrough

Start with the sample to spot practical issues, then compare against one week both adults would actually eat. Page 1 shows the weekly totals. Pages 2–3 give both sets of portions. Page 4 is the shopping checklist. Print page 5 single-sided at actual size for cut-out labels. Page 6 shows a swap and provides room for each person's notes. The swap is a separate preview. The list and labels match the original menu.

Three observations to check with the household are the 350 g cooked rice servings, the 4.1 kg of yogurt and the eleven 250 g rice packs. The numbers pass the calculation checks. The walkthrough should establish whether the servings, packaging and frequency work for both people. Confirm exclusions before using any menu.

**Remaining exit criterion** — record each tester's feedback on the solo dinner, shared swap and any impractical quantity. Rerun the actual household choices and reconcile any changes before closing Milestone 0. Keep personal data and notes in a private location. The included fixtures should remain fictional.

### Check the arithmetic

* [Daily totals](docs/milestone-0/days.csv) include all 14 person-days with targets, actuals and floors.
* [Portion ledger](docs/milestone-0/portions.csv) contains the 224 ingredient entries, their preparation state and FoodData Central IDs.
* [Bag ledger](docs/milestone-0/bags.csv) connects each raw bag with the two cooked portions.
* [Shopping ledger](docs/milestone-0/shopping.csv) separates required, purchase and surplus quantities. Member shares include proportional bag rounding and are displayed to six decimal places. Calculations retain exact fractions.

For Sunday, 6.5 oz and 6 oz cooked chicken require 15.625 oz raw at an assumed 80% yield. The bag rounds up to 16 oz. Tuesday and Friday add 17.5 and 17 oz. The three bags total 50.5 oz, so the illustrative 4 oz increment gives a 52 oz purchase. The extra 1.5 oz stays out of the nutrition calculation.

### Run locally

The existing project environment is in `.venv`. From a fresh checkout with Python 3.11 or later, create it with `python -m venv .venv` and install dependencies with `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`. Run these PowerShell commands from this directory.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe reference\python\meal_engine.py
.\.venv\Scripts\python.exe reference\python\print_week.py
```

The engine uses Python's standard library and the `tzdata` package for time zones on systems without an IANA database. The print script uses ReportLab and rebuilds only the six-page example and four CSVs. Its page layout and review prompts are specific to the sample schedule. The tests exercise the [worked fixture](reference/python/tests/test_milestone0.py) and the [expanded catalog](reference/python/tests/test_catalog.py) with the same engine.

For a separate local calculation, copy [example_week.json](reference/python/example_week.json) to `week.local.json`, edit the copy, then run `.\.venv\Scripts\python.exe reference\python\meal_engine.py week.local.json`. This writes the result to the terminal only. The project ignores `*.local.json` and `private/` in Git. They are ordinary unencrypted files.

* Days use Sunday = 0 through Saturday = 6. Each menu row selects three recipe IDs in meal, snack and dinner order. All seven rows remain populated when the lead skips a day.
* The original fixture supplies estimated expenditure (`tdee`), a seven-day daily average, protein and fiber floors in grams, and excluded ingredient IDs or allergen tags. Set `fast` and `feast` separately to a weekday number or `null` for off. Set `refeed` to any unused day within that profile. Its default is Tuesday. A previous household-level feast applies only to members without a `feast` field. For calculated expenditure, use the 1B example above.
* `household` uses all shared slots. For `dinner_only` or `independent`, include the member's own seven-row `menu`. A different `dinner_time` splits otherwise shared bags. `bagging` accepts `shared_dinner` or `individual`.

### Data and limits

The catalog records the [USDA FoodData Central SR Legacy data](https://fdc.nal.usda.gov/download-datasets/) from April 2018. Each ingredient has a FoodData Central ID and its source description. Values are energy in kcal, protein in grams and total dietary fiber in grams per 100 g of edible food. USDA nutrient IDs are 1008, 1003 and 1079. Catalog portions use 50 g per large egg, 64 g per pita, 118 g per medium banana and 4.5 g per teaspoon of olive oil. Each ounce is 28.349523125 g.

Rice, quinoa and pulses are purchased cooked in this example. Produce is edible weight without trim allowance. Store increments and the original spec's yields (chicken and sirloin 80%, salmon 82%, shrimp 78%) are illustrative. Check package sizes and actual cooked weights. The appliance, cut and cooking method can affect results. Allergen tags support the test cases and cannot establish absence of cross-contact.

The fish notice follows [FDA Food Code §3-501.13(E)](https://www.fda.gov/media/194741/download#page=98). No cooking temperatures, times or supplement doses are provided. The reference includes [21-day intake calculations](reference/python/calibration.py) for fictional histories. The web pilot supports personal tracking and cloud sync. Android delivery remains on the roadmap.
