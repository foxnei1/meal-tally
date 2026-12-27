# Meal Tally · Cove web pilot

[Desktop view](../docs/web-pilot/desktop.png) · [Phone view](../docs/web-pilot/phone.png) · [Next 14 days](../docs/web-pilot/upcoming.png) · [Two weeks on a phone](../docs/web-pilot/upcoming-phone.png) · [Weekly targets](../docs/web-pilot/week.png) · [Schedule editor](../docs/web-pilot/schedule.png)

## Sync a hosted household

[Register by email](../docs/web-pilot/hosting.md#registration-and-account-management) or use an invitation. A verified new owner starts with a private sample plan. Creating one does not upload a browser household. Use **Account** to leave as an adult or delete a login. Review the effect on shared records first.

[Household access](../docs/web-pilot/hosting.md#household-access) lets the owner invite adults, assign starting profiles, resend codes and revoke access. Each adult signs in independently. Only the owner can replace the shared plan with a backup.

See the [3A guide](../docs/web-pilot/hosting.md#sync-devices) to connect devices, copy an existing plan or recover from a conflict. The local instructions below describe browser storage. In cloud mode, confirmed changes and backup replacements affect every connected device.

## Run locally

Use Node 24 and npm. From the repository root run the following commands.

```powershell
Set-Location web
npm ci
npm run dev
```

Open the local address Vite prints. The sample uses two fictional adults in America/Chicago. Calculations run in the browser without an account, database or Python service.

On a phone, use **More** for Recipes, Schedule, Progress, Household and Backups. Today, Week, Groceries and Prep stay on the bottom bar.

## Test selected parts of the planner

From `web/`, run `npm run fuzz -- --list` to see each target. Try `npm run fuzz -- portions weekly --runs 10000 --seed 20261215` to compare the daily and weekly searches with exhaustive results. The [fuzzing guide](../docs/fuzzing.md) explains how to replay a failure. The default suite includes the [milestone review](../docs/milestone-review.md) cases.

## Price the grocery list

1. In **Groceries → Store & budget**, enter a weekly budget and an optional override for the selected week. A blank override restores the usual budget. Keep **My store** for manual pricing and give it a name if you like.
2. Under **Household purchases**, select **Price** beside a food. With **Whole packs**, 50.5 oz of raw chicken takes two 2 lb packs. At $7.49 a pack the estimate is $14.98. For loose produce, select **By amount** and enter a price for a known quantity such as 1 lb.
3. Check the purchase form and usable weight. A can’s net weight may exceed the drained amount. Saving a package size replaces the sample increment for this store and recalculates purchases from the household requirement. Portions stay the same. Review any checked items affected by the change.
4. **Show unpriced** finds remaining gaps. The budget covers the full basket, including checked items. The unchecked amount only covers priced items still to buy. Until every item has a price, the app labels the sum as a subtotal. Swap previews show coverage for both lists.

## Connect Kroger

The configured local server forwards store and product requests to Meal Tally’s [Kroger Edge Function](../supabase/README.md). The Kroger credentials stay in Supabase. The server uses a separate pricing token in the ignored `web/.env.local` file. A fresh checkout needs its own configuration. For the hosted build follow the [private pilot guide](../docs/web-pilot/hosting.md).

1. Choose **Groceries → Store & budget → Kroger**. Enter a ZIP code, choose **Find stores**, select a store and choose in-store shopping, pickup or delivery. Lower advertised promotions are optional. Check membership conditions at checkout. Taxes and fees are excluded.
2. Select **Price**, search, then choose a product. Try `boneless skinless chicken breasts` to distinguish raw meat from deli slices. Check [the quantity and cost](../docs/web-pilot/sizing-auto.png) and choose **Save match**. When the size looks right, there is nothing to type. **Adjust size** lets you correct it once for future weeks. Each store and shopping method keeps separate selections.
3. Saved matches refresh automatically when you open the grocery list or preview a swap. During use, prices update shortly before they expire. Checks pause while the tab is hidden, idle or offline and resume when you return or reconnect. **Refresh prices** checks again immediately. Live prices stay in memory for up to five minutes. A missing, expired or unavailable price leaves a gap in the estimate. The match and your chosen size stay saved.

### How the size estimate works

The [phone preview](../docs/web-pilot/sizing-auto-phone.png) shows a simulated two-pound package. A product sold by weight uses the price per pound. A carton marked `12 ct / 24 oz` supplies twelve eggs. A yogurt pack marked `4 × 5.3 oz` supplies 21.2 oz. When two label measurements of the same kind disagree by more than 2% of the larger amount, confirm a size manually. Cooked grains and drained foods may need a usable quantity from the label. Choose a shortcut only if it matches your package.

**Estimated size** indicates an approximate conversion, such as grams per avocado or slices per loaf. Produce estimates use the [FDA vegetable weights](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/nutrition-information-raw-vegetables), [fruit reference weights](https://www.govinfo.gov/content/pkg/CFR-2024-title21-vol2/pdf/CFR-2024-title21-vol2-chapI-subchapB.pdf#page=191) and the [UC Agriculture and Natural Resources buying guide](https://ucanr.edu/sites/default/files/2024-03/395915.pdf#page=3). We approximate 50 mL of juice from one lemon as 50 g. For bread and pita we divide weight by the catalog serving weight and round to the nearest piece. These estimates affect shopping only.

Store lookup sends the ZIP code to Kroger. Automatic checks send store and product IDs through Meal Tally’s pricing server, along with the shopping method. Searching also sends your search term. No household, nutrition or progress records are sent.

See [store setup](../docs/web-pilot/store-setup.png), [product selection](../docs/web-pilot/price-match.png) and [a matched grocery on a phone](../docs/web-pilot/matched-phone.png). The screenshots use simulated store and product data.

## Review a Kroger cart

The pilot uses [this local address](http://127.0.0.1:5173/) for customer sign-in. Use the same browser profile as your saved household. The app owner must complete [Kroger cart setup](../supabase/README.md#kroger-cart-setup) once.

1. In **Groceries**, choose the week and **Household purchases**. With a Kroger store selected, open **Review Kroger cart**. It uses existing matches for the whole week, including aisles hidden by filters. Checked groceries are skipped.
2. Choose **Pickup** or **Delivery**. In-store shoppers start with pickup. The choice applies to this cart only. Uncheck items you already have and adjust quantities with **−** and **+**. Changes stay in this review.
3. Expand **Handle separately** for weighted purchases, missing or manual matches, unavailable items and products whose fulfillment or price could not be verified. Buy those separately. The estimate only covers selected packages. Review your store, any discounts, taxes, fees and final prices at Kroger.
4. **Connect Kroger** opens the official sign-in page. Approve cart access and return to Meal Tally. Choose **Review products** to check the final list. Only **Add to Kroger cart** sends it. A price or product change requires another review.
5. **Open Kroger cart** to verify additions and check out. The [public Cart API](https://developer.kroger.com/api-products/api/cart-api-public) adds products and can increase existing quantities. If the result is uncertain, look in your cart before sending again. Meal Tally does not automatically retry, check off groceries or place an order.

**Disconnect** clears the local connection. The session lasts up to four hours and ends on server restart. Your weekly matches, sizes and grocery checks are independent of sign-in. Screenshots use simulated data for the [review](../docs/web-pilot/kroger-cart.png), [mobile view](../docs/web-pilot/kroger-cart-phone.png) and [confirmation](../docs/web-pilot/kroger-confirm.png).

## Compare with Kroger

1. Select the matching week in **Groceries → Household purchases**. Once you have Kroger matches, open **Compare with Kroger**. You can also open the comparison immediately after sending a cart to keep the selections you just reviewed. Reopening later uses the current prices and unchecked groceries. The app keeps no cart history.
2. Match pickup or delivery and check the price source in the blue panel. For example, an in-store match can have a different price at pickup. The method switch filters eligible packages. It leaves your saved store and prices alone.
3. Enter Kroger’s **Items**, **Subtotal** before discounts and **Savings**. Use zero if there are no discounts. Enter a savings amount once, with or without the minus sign. The app compares the net totals before taxes and fees. **More** and **less** show how Kroger differs from the selected packages. A dash indicates missing information.
4. If the counts differ, open **Show All Items** at Kroger. Three packages of the same product count as three items. A 12-egg carton counts as one item. Check for products already in the cart and purchases under **Handle separately**. Use the checkboxes and quantity buttons to model the same list. Comparison edits never submit, change the grocery list or enter a backup.

The [desktop](../docs/web-pilot/cart-audit.png) and [phone](../docs/web-pilot/cart-audit-phone.png) examples use simulated totals. A product marked **Estimated size** uses an approximate yield. Check the package label before adjusting it. A partial package left over after rounding up is expected. A warning identifies a shortfall, an extra whole package, a shared product or a size mismatch. For example, if two compatible 12 oz requirements use the same 32 oz product, you may need only one package. Verify that the match is intentional before combining them.

The estimate includes lower advertised prices only when enabled under **Store & budget**. Membership, coupons and conditional promotions can change the amount at checkout. When a regular price is missing, the comparison leaves the regular subtotal and savings unknown. A matching dollar total alone cannot establish that each quantity is correct.

## Back up or restore a household

[Backup screen](../docs/web-pilot/backups.png) · [Phone](../docs/web-pilot/backups-phone.png) · [Compare households](../docs/web-pilot/restore.png) · [Phone preview](../docs/web-pilot/restore-phone.png)

1. Save your edits or a household draft, then open **Backups**. Check the names and counts under **In this browser** or **Current cloud plan**. Select **Download backup** and find the timestamped JSON file in your downloads. Keep it somewhere private. Anyone with the unencrypted file can read the household’s records.
2. To test a file or move to another browser, open **Backups** there. Download a copy of its current household first if you want to keep it. Click **Choose backup** or drop one JSON file onto the file picker. Use localhost, 127.0.0.1 or HTTPS for the browser’s checksum support.
3. Review the creation time, names, record counts and planning dates. The app verifies the checksum, catalog, ingredient units, dates and household references. It recalculates three weeks and checks the grocery list before showing the preview. **Cancel** leaves your household untouched.
4. In a cloud plan, choose one imported adult for each linked account and pending invitation. Use the email and current profile to identify each person. If the backup has too few adult profiles, review household access first. Check for any warning about fewer saved weeks.
5. To proceed, check the replacement box and choose **Replace household**. The file replaces the entire saved household, including its draft. Meal Tally opens Today with the restored menu lead. In browser mode, subsequent edits stay in this browser. In cloud mode the confirmed plan is saved to Supabase. Repeat the download when you want a newer copy.

The file includes personal goals and schedules, family portions, the rotation and dated swaps, prep settings, checked purchases, weights, confirmed intake and any saved draft. Budgets, manual prices, package sizes and selected store and product IDs travel with the household. Live prices and credentials stay out of backups. The file includes saved weekly versions and the original plan revision for confirmed intake. Household recipes, drafts and ratings travel with the backup. Starter recipes, photographs and nutrition data come from the matching app catalog.

**Conflict downloads.** Keep the session connected to use **Download my draft**. The app fetches the latest saved weeks and combines them with any pending versions. A recovered file still contains your proposed settings, grocery checks and logs. Restoring it can overwrite newer edits in those sections. Save the current cloud backup first. An older `unsaved-meal-tally-…` file may omit saved weeks and is blocked by its original filename.

**Recovery.** If the browser cannot read its household, **Download original data** lets you keep the unreadable file before restoring a verified backup. If another tab saved changes, reload and review its household first. If the browser runs out of storage, the original stays in place. A damaged, incompatible or oversized file (over 16 MB) cannot replace the household.

## Household recipes and ratings

[Browse](../docs/web-pilot/recipe-list.png) · [Edit a dish](../docs/web-pilot/recipe-edit.png) · [Review a serving](../docs/web-pilot/recipe-review.png) · [Rate a dish](../docs/web-pilot/family-stars.png)

1. Open **Recipes**. Choose **Add recipe** or open any starter dish and choose **Make a copy**. For an import, choose **Import recipe → Use an example → Read recipe**. You can also paste one recipe or upload a text or JSON file up to 100 KB. The [sample file](../docs/web-pilot/blueberry-walnut-bowl.txt) shows the expected headings. A single Recipe JSON-LD object, including one in an `@graph`, and a **Download recipe** file work too. The app reads the supplied content locally. It does not fetch web pages.
2. Check the name, meal slot, serving count and each original line. Quantities and adjustable ranges are for the **whole recipe**. For example, 300 g of yogurt in two servings becomes 150 g each. Use a decimal or fraction, such as `1 1/2`. Check cooked, raw and drained weights. The editor supports compatible mass units, teaspoons and tablespoons for oil, and counts for foods sold by the piece or slice. Weigh ingredients measured in cups before entering a mass. Combine duplicate foods into a single line.
3. Choose **Fixed** for a set amount, or give the planner a minimum, maximum and step for an adjustable ingredient. Keep each preparation step on its own line. **Save draft** keeps work in progress out of swaps and generated meals. Use **Resume draft** in Recipes to continue. Ingredients must match the 54 catalog foods. If one is missing, keep the recipe in draft until you can verify a suitable match.
4. **Review recipe** shows a base portion, nutrition, preparation states, tagged ingredients, household exclusions and directions. Check the original recipe and labels. The app checks catalog ingredients only. Confirm the review and choose **Approve recipe**. Go to **Household recipes** in the collection menu to see approved dishes. The usual weekly nutrition, portions and diner exclusions still apply when planning.
5. **Edit recipe** creates another version on approval. A saved swap, plan history entry or offline meal keeps the version served. **Download recipe** saves one recipe with its source and original ingredient text, without household ratings. A full household backup includes drafts, all versions and ratings.

To record feedback, open a recipe in the library or from a planned meal. Use **Rate for** and select one to five stars. Any adult with household access can record a family member's feedback, including a child's. Choose a different star to update it or **Clear rating** to remove it. **Everyone’s ratings** lists individual scores. Each person has one vote per dish, shared across versions. Unrated members contribute nothing to the average. Removing a member removes their votes. **Rated** and **Unrated** filter the library by whether anyone has voted. Ratings are shared with the household.

## Family favorites and variety

1. Open **Week → Regenerate meal plan**. Choose **New week** or **New rotation**. **Use diner ratings** starts on each time you open the planner. Uncheck it to ignore votes for that preview and its swaps. **Recalculate portions** always keeps the dishes.
2. Generate the preview and expand [**Why these meals?**](../docs/web-pilot/rated-menu.png). Select a day to see who is eating each dish. A child joining dinner influences only dinner. A fasting adult has no vote that day. A scheduled refeed breakfast stays fixed.
3. Choose [**Swaps**](../docs/web-pilot/recommended-swaps-phone.png) beside a meal for up to three alternatives. Each suggestion passes a fresh check of the whole week. Choose **Use** to try a dated swap. Review the portions, warnings and shopping changes, then save or discard the preview.

A favorite averages at least four stars from those diners with no votes below three. One or two stars reduce a dish’s chances. Three stars are neutral, and people who have not voted are left out of the average. Use a food exclusion to block an ingredient. The planner spaces out recent repeats for the same diners and gives approved household recipes a small boost when those diners have yet to rate them. A narrow set of compatible meals can still lead to repeats.

[**Recipes → Swap a meal**](../docs/web-pilot/smart-swaps.png) ranks choices for the date and diners you select. A **Suggested** dish has no one- or two-star votes from these diners. **Check warnings** means the week already has a warning of that kind for that person. Review the updated amounts before accepting. The regular recipe browser still shows the overall family average.

## Browse recipes and swap a meal

[Recipe library](../docs/web-pilot/recipes.png) · [Phone](../docs/web-pilot/recipes-phone.png) · [Meal choices](../docs/web-pilot/swaps.png) · [Phone choices](../docs/web-pilot/swaps-phone.png) · [Swap preview](../docs/web-pilot/swap-review.png) · [Phone preview](../docs/web-pilot/swap-review-phone.png)

1. Open **Recipes** and search by dish or ingredient. Try `quinoa chicken`. Choose **Greek chicken** to view its base serving, ingredient ranges, equipment and draft directions. **Print recipe** gives you [one base serving](../docs/web-pilot/greek-chicken-base.pdf). Open the recipe from a planned meal to print [the actual batch and individual portions](../docs/web-pilot/greek-chicken-scheduled.pdf).
2. Use **Choose a date** or open **Swap meal** on a planned dish. Choose a date from the current week or either of the next two. **Meal 1**, **Snack** and **Dinner** each have their own choices. **Compatible only** shows swaps that pass weekly checks without warnings, including accepted meal limits.
3. Check the names under **Menu**. **Household** covers the menu lead, adults sharing this meal and family diners joining it. A fasting adult skips the meal. Adults with separate meals can change just their own menu. A food exclusion for any participating diner blocks the swap and identifies the ingredient.
4. Compare the current and proposed dishes. Expand each person’s portions and any changes to other meals. Review the week’s targets, purchases and prep bags. **Cancel preview** leaves the plan untouched. Confirm any warnings, shortfalls or changes to checked groceries before saving.
5. To undo a swap, reopen that date, menu and meal, select **Restore** and confirm the preview. Each swap affects only that date. The three-week rotation and logged intake stay intact. Household setup keeps dated selections during menu matching unless you choose **Remove dated meal swaps**.

In the sample rotation, find the Wednesday with **Salmon + greens** and preview **Greek chicken**. Both adults meet their weekly targets of 11,900 and 15,400 kcal. The chicken purchase goes from 52 to 68 oz. With separate menus on the same rotation, swapping only Adult B’s dinner brings it to 60 oz.

## Shop and prep for the week

[Grocery list](../docs/web-pilot/groceries.png) · [Phone](../docs/web-pilot/grocery-phone.png) · [Household shares](../docs/web-pilot/grocery-shares.png) · [Change review](../docs/web-pilot/shopping-review.png) · [Prep](../docs/web-pilot/meal-prep.png) · [Dinner label](../docs/web-pilot/bag-phone.png)

1. Open **Groceries**. Choose this week or one of the next two. The list covers Sunday through Saturday. It combines measured plates and family servings, including shared meals on an adult’s fast day. The bold amount is what to buy. Rows show extra quantities and pack counts where applicable. Package sizes are sample shopping increments. Check actual store sizes and whether the amount is raw, cooked or drained.
2. Select an aisle, search, or hide checked items. Open the arrow beside an item for a breakdown. Use **Household purchases** to switch to any diner’s contribution. Personal shares include their part of raw bag rounding. The household keeps any package surplus. An approximation sign marks rounded display values.
3. **Copy Markdown** and **Print list** include all aisles in the selected view, even if search or filters hide some rows. Only the household checklist has checkboxes. The local revision covers the whole saved household. Checks follow the week’s Sunday date across reloads. Cloud mode also shares them with connected devices.
4. Open **Prep**. Compare **Shared dinners** with **Individual bags**. Compatible shared dinners use one raw bag per meal and serving time. The preview lists changes to the quantities needed and purchased. Choose **Use for this week** to apply it. The household default and other weeks stay intact.
5. When a checked item’s required amount, purchase amount or purchase form changes, review it before confirming. Removed items appear in the same review. Cancelling keeps the saved checks and plan. Saving clears affected checks, even when two different raw amounts round up to the same pack count.
6. Expand any grain or pulse to see its cooked quantities by day. Dinner labels show raw amounts, cooked targets and each person’s portion. Family portions are cooking estimates. The ratio follows the printed order of names. **Portions and recipe** opens the whole dish. Dinners that need no raw bag have their own list.

Print the [example shopping list](../docs/web-pilot/family-groceries.pdf) and [matching prep sheet](../docs/web-pilot/family-prep.pdf) for six fictional diners. The sheet includes a daily table and cut-out labels. Times on labels identify planned meals. Cooking schedules and timers remain unavailable. The seafood notice follows the [FDA Food Code, section 3-501.13(E)](https://www.fda.gov/media/194741/download?attachment=#page=98). Follow [FDA handling guidance](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling) and [cold storage limits](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts).

## Set up a household

[Basics](../docs/web-pilot/household.png) · [Adult profile](../docs/web-pilot/profile.png) · [Three-week review](../docs/web-pilot/review.png) · [Phone review](../docs/web-pilot/review-phone.png) · [Saved plan](../docs/web-pilot/saved-plan.png)

1. Open **Set up household** or **Household**. In [Who’s eating?](../docs/web-pilot/family-setup.png), keep one or more adult plans and add any family adults and children. Choose a time zone, a menu lead and which meals the adults share. Other adult plans can use an offset rotation for separate meals. Choose whether to combine compatible dinner portions in one prep bag.
2. For each adult plan, enter a name and replace the sample numbers. Enter maintenance calories or select **Use measurements** to estimate maintenance from age, height, weight, equation and activity. Choose **Lose**, **Maintain**, **Gain** or **Custom**. The calculation uses only the selected inputs. Entering a starting weight enables the weight-based warning even with known maintenance. Equation-specific warnings require **Use measurements**.
3. Enter protein in grams or as a goal weight in pounds multiplied by grams per pound. Set the fiber minimum, daily eating window, fast, feast and refeed. Select exclusions by ingredient or food group. Only the diners eating a given meal participate in its exclusion checks.
4. For each family adult or [child](../docs/web-pilot/child-serving.png), choose the shared meals to include, an amount per dish and any exclusions. Dinner starts selected. The same amount applies to each selected meal. Children also need an age group. A parent’s fast never removes another person’s meal.
5. In **Review**, expand **Daily meals** to see each person’s dishes. If a week is blocked, choose **Find matching menus** under **New rotation**. The planner looks for alternatives across the 48 starter recipes and approved household dishes and favors keeping dishes that fit. If conflicts remain, **Save draft** preserves the proposed profiles and menu choices separately. **Resume setup** reopens them. The active plan stays available.
6. **Household** changes recurring defaults. **Schedule** changes the selected week. A weekly edit to meal times inherits later changes to the usual fast day. A different fast day selected for that week remains in effect and appears in the review. To clear all weekly exceptions and prep overrides, use the checkbox under **Basics**.

**Local storage and privacy.** Anyone using the same browser profile can see every saved profile and plan. [The repository](src/data/localStorageRepository.ts) saves profiles, menu choices, dated exceptions and any saved draft together in a versioned local storage record. Older two-adult records and drafts open with their original adult IDs. Saving writes the newer format. Reloading the same origin reconstructs portions from those inputs. The app checks the catalog digest, data shape and previous revision before replacing the record. Invalid data and stale writes trigger an error. Keep the same browser, host and port. Download a backup before clearing site data or closing a private session. The hosted app also supports [optional household sync](../docs/web-pilot/hosting.md#sync-devices).

## Meal limits and refeed breakfast

Open **Household**, choose an adult profile and scroll to [Meal limits](../docs/web-pilot/meal-limits.png). Each adult has their own settings. Newly added adult plans start with refeed and limits off. The sample and older profiles retain their existing refeed choices.

If a personal snack limit rules out every regular portion of **Banana oat parfait**, the planner can try 20 g of dry oats per serving. For **Orange and almond yogurt**, it can try 20 g of pitted dates. The base recipe stays the same. Open the scheduled meal to check each person's amounts before mixing. The printed recipe shows each plate alongside the batch total for two to four diners and lists larger groups separately.

1. Turn **Meal limits** on. Edit the starting values of 1,000 kcal for a meal and 500 kcal for a snack. A limit applies to the full amount at a sitting, including both servings if the planner doubles a meal. Breakfast uses the meal limit. The planner keeps the original weekly goal, protein and fiber settings. Other people's limits and family servings are independent.
2. In **Usual schedule**, switch **Refeed day** off to spread its calorie allowance over the ordinary eating days. **Fast day** and **Feast day** have separate switches. Turn feast off as well for evenly distributed eating days. **Schedule** edits just the selected week. Review any existing weekly overrides.
3. To add [a fourth meal](../docs/web-pilot/breakfast-day-phone.png), enable refeed, choose the weekday, then switch on [Refeed breakfast](../docs/web-pilot/refeed-options-phone.png). Select an earlier time, a breakfast recipe from the first-meal or snack library, and a quarter to a full serving. Its nutrients count toward the same daily goal. The planner can adjust other portions. Meal 1, snack and dinner keep their times. Change the breakfast recipe from the schedule controls. The breakfast applies only to this adult.
4. **Review** shows the gap from the preceding window close to the first meal following a full fast. With the example noon–6 PM window and Monday fast, Tuesday at noon gives a 42-hour planned gap. Tuesday breakfast at 8 AM makes it 38 hours and extends that day's window to 8 AM–6 PM. These are schedule calculations.
5. Select **Find matching menus** if existing dishes cannot fit. Check **Daily meals**, warnings and shopping changes before saving. Dated swaps stay pinned unless unlocked. A recipe with an excluded ingredient or an oversized fixed serving can still block a plan.

The planner aims for the closest portions within ±15 kcal per ordinary eating day and ±105 kcal per week. A full fast stays at zero. If a day reaches the combined meal limits, the planner can use up to 50 kcal less than that capacity. An approximate plan allows up to ±50 kcal per ordinary eating day and ±2.5% per week and requires review.

**Week** shows the planned and target totals. A weekly difference of 105 kcal or less won’t trigger a meal-limit shortfall message. Individual meal limits still apply in full.

With six eating days, two 1,000 kcal meals and a 500 kcal snack each day leave room for 15,000 kcal per week. A 16,018 kcal goal would leave a gap of at least 1,018 kcal. Exact portions can leave a larger gap. The app shows the difference. **Lose** accepts the limit-related gap, as does **Custom** with an explicitly lower target weight. **Maintain**, **Gain** and other custom targets show a warning to acknowledge before saving. Low-intake warnings and the usual protein and fiber checks still apply.

## Regenerate a meal plan

Open **Week → Regenerate meal plan** or use the same [controls](../docs/web-pilot/regenerate-select.png) in **Household → Review**. If a schedule change blocks the week, choose **Regenerate meal plan** in Schedule to include that edit in the preview.

- **Recalculate portions** keeps the dishes and reviews serving sizes across all three weeks.
- **New week** only changes the selected seven dates.
- **New rotation** creates a repeating three-week menu. Weekly exceptions and manual swaps still apply to their own dates. Leave **Keep my manual meal swaps** checked to protect those selections.

When a profile change leaves the current dishes unable to meet a target, **Household → Review** automatically previews a repair. It tries the same dishes first, then searches for replacements while keeping your limits, exclusions and manual swaps. If the daily choices exceed the weekly tolerance, the planner tries up to three alternatives for each unlocked meal of the first affected adult. If a locked swap is on a blocked day, **Try replacing conflicting swaps** previews changes only where the locked choices prevented a match. Check the list of replaced swaps before saving. **Discard preview** restores the original menu for review. Choose **Find matching menus** to retry.

The planner tries one serving per meal first. With second servings enabled, an adult can have two equal servings of either Meal 1 or Snack at the same time. The [preview](../docs/web-pilot/regenerate-preview.png) names the person, date and dish. Plate quantities, prep and grocery totals already include both servings. A [full fast](../docs/web-pilot/regenerate-week.png) has no personal meals. Others can still eat the family meal.

Review changes, warnings and any shortfalls before choosing **Save meal plan** or **Save household**. If checked grocery amounts change, review the list update too. **Discard preview** leaves the saved plan intact. Regenerating a week preserves recorded intake.

## Plan history

1. Select **Week → Plan history** or open **Progress → Plan history**. To start an empty history, select **Save current plan to history**. It captures three weeks with grocery checks, planned calories, plate amounts and prep bags.
2. Choose the week, saved version and diner. Select a day and expand a dish to compare personal quantities and the batch. Open **Groceries** or **Prep** for the household totals at that revision. [Example saved week](../docs/web-pilot/week-history.png)
3. Saving a menu, schedule or household change preserves the previous weeks and the changed results. The version number follows the household revision. Individual grocery checks can advance that number between saved versions.
4. For an **As planned** entry, open that day in **Progress** and choose **View original portions**. Older entries without a matching snapshot keep their calorie totals. Meal Tally cannot recover the original portions for those days.

History is read-only. A confirmed owner backup replacement replaces the archive. The offline copy contains the last confirmed three weeks. Open older versions while connected. [Enable offline viewing](../docs/web-pilot/hosting.md#offline-viewing)

## Track progress for an adult

[Weight goals](../docs/web-pilot/goals.png) · [Chart](../docs/web-pilot/progress.png) · [Phone](../docs/web-pilot/progress-phone.png) · [Daily check-in](../docs/web-pilot/check-in.png) · [Preview a change](../docs/web-pilot/calorie-review.png)

1. In **Household**, choose an adult plan. **Lose** and **Gain** use a positive rate in lb/week or kg/week. **Maintain** starts at the maintenance estimate. **Custom** keeps your own daily average. The optional target weight appears on the chart and stays separate from the protein reference weight.
2. Save the household and open **Progress**. The adult switcher changes whose journal you see. Enter a morning weight, confirmed daily intake or both. A scheduled fast remains untracked until you confirm it. **As planned** copies today’s resolved calories and the saved revision. For earlier dates enter the actual total and confirm whether the current goal applied. Select an entry in **History** to correct or remove it.
3. On the chart, choose 7, 30 or 90 days, or all dates. Select a reading to edit it. Each average includes the readings available on that date and the preceding six calendar days. Trend change compares the first and last averages in view. Missing dates stay empty.
4. **Calorie review** needs four readings seven days apart and 21 confirmed intake days between them. Expand the missing dates to fill gaps. An older complete estimate can stay visible while you finish the latest window. **Exclude the first seven days** skips the first week of your history for this review.
5. A suggestion requires a consistent rate goal, three consecutive weekly misses in the same direction and support from the intake estimate. **Preview change** checks three upcoming weeks. **Approve change** applies the new average from next Sunday. **Cancel** preserves the plan. When changing the underlying energy or weight goal in setup, review the reset of any earlier calorie adjustments before saving.

These estimates use the simplified planning math in [`4.7](../meal_tally_technical_specification.md#47-intake-and-weight-trends-calibrationts). The [NIH Body Weight Planner](https://www.niddk.nih.gov/bwp) explains limitations and intended adult use. The chart and suggestions are for planning. Discuss medical concerns with a clinician.

Journal entries are shared within the current household, including connected devices in cloud mode. Removing an adult deletes their journal. Prior saved meal plans retain the names and portions recorded at publication. Renaming an adult keeps their history. Previously saved profiles and drafts open without a write. The next save upgrades the local record to version 6 and keeps older weekly rates in their original units.

## Cook one dinner for the family

[Review six people](../docs/web-pilot/family-review.png) · [Open a recipe](../docs/web-pilot/family.png) · [Phone view](../docs/web-pilot/family-phone.png)

Choose **Add adult plan** for anyone who needs measured plates. **Add family adult** and **Add child** contribute to the family bowl. Choose ¼ to 2 servings of the original recipe for each, in quarter-serving increments. Changing an adult’s target leaves these estimates alone.

For a child aged 1–2, 3–5, 6–12 or 13–17, the guide shows [USDA lunch and supper program minimums](https://foodbuyingguide.fns.usda.gov/Content/TablesFBG/Chart4B_FBG_CACFP_Meal_Pattern_for_Children_and_Adults_Lunch_and_Supper.pdf) by food group. A parent chooses the cooking estimate separately. [Let children decide how much to eat](https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Making-Sure-Your-Child-is-Eating-Enough.aspx) and [adapt the food texture and size for young children](https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html). Child profiles have no calorie goals, weight tracking or fasting settings.

Open a shared dinner and use **Set aside for** to check each plate. **Total** includes the **Family** column. In the [four-person Greek chicken example](src/app/family.test.ts), the measured plates take 6 and 8 oz of cooked chicken. A family adult at one serving and a child at half a serving add 9 oz together. Cook enough for 23 oz total, set aside the two plates and serve the remaining 9 oz from the bowl. The recipe’s yield and prep rounding give 29 oz raw in one shared bag.

## Browse the sample plan

1. Open **Next 14 days** from **Today** or **Week**. The list starts tomorrow and includes the fourteenth day. Open any meal for the photo, both adults' portions and recipe steps. Close the recipe to resume browsing. Choose a date to see the day's full breakdown.
2. Find a Monday. Adult A has a full fast. Switch to B to see all three meals and the solo portions. **Today** returns to the current day.
3. Open **Week** and switch between **This week**, **Next week** and **In 2 weeks**. Each view shows seven household dinners, the active adult's totals and the daily targets.
4. Pick **Next week** and select **Edit my schedule**. Change A's daily window from noon to 10:30 AM and select **Use schedule**. In the 14-day view, only A's meals for the edited week move earlier. B keeps the original hours.
5. Try Tuesday for A's fast. The editor flags the existing refeed and keeps the previous dates. Changing profiles preserves both drafts. Apply them together with **Use schedule**, or cancel to discard the edits. Infeasible plans cannot be applied. Approximate plans show their shortfalls and require explicit acceptance.

The [original menu](../reference/python/example_week.json) and [two alternate menus](../reference/python/rotations.json) repeat on a three-week cycle anchored to Sunday, June 14, 2026. The planner uses the household date at load or reset. Each menu stays on the same dates as future weeks become current. At a week boundary, the displayed fast uses the adjacent week's actual hours when available. At the outside edges of the preview it assumes the same recurring hours.

Before saving a household, **Reset sample** restores the example schedules and menus, including any meals you swapped.

## Verification

Run `npm run check` in this directory for lint, strict type checks, Vitest, the production build and a local check of the static hosting files. `npm run preview` serves the built files. Neither command deploys anything.

| Suite | What it verifies |
| --- | --- |
| [Golden examples](src/domain/nutrition/fixtures.test.ts) | Reads all 39 cases in the [manifest](../reference/python/tests/fixtures/manifest.json), compares complete results and checks the catalog version and digest. |
| [Stress matrix](src/domain/nutrition/stress.test.ts) | Reconstructs 450 fixed-menu cases from the [1C ledgers](../docs/nutrition-stress-test.md). Checks household outcomes, bag and purchase counts, plus 540 members' budgets, targets, achieved kcal, warnings, shortfalls and failure codes. |
| [Calculation rules](src/domain/nutrition/rules.test.ts) | Checks all 301 valid weekday assignments and rejects collisions. Covers energy rounding, unit validation, clock changes, portion limits, exclusions and confirmed intake. |
| [Household profiles](src/app/household.test.ts) | Checks target modes, meal sharing, exclusion matching and review warnings. |
| [Family portions](src/app/family.test.ts) | Checks cooked plates, family servings, raw bags, a fasting parent, a third adult and exclusions during menu search. |
| [Recipes and swaps](src/app/swaps.test.ts) | Checks ingredient searches, all 48 base recipes, shared and separate swaps, dated restoration, exclusions, purchases and prep. |
| [Groceries and prep](src/app/kitchen.test.ts) | Reconciles shares, raw bags, purchase rounding and daily grain totals in both bag modes. Checks exports and weekly changes. |
| [Pricing calculations](src/app/pricing.test.ts), [budget controls](src/features/pricing/Budget.test.tsx) and [refresh checks](src/features/pricing/useMatchedPrices.test.tsx) | Check package labels, usable amounts, partial baskets, saved matches, weekly limits, expiry, reconnect and retry behavior. |
| [Kroger](server/kroger.test.ts) and [Edge Function](server/kroger-edge.test.ts) | Use simulated responses to check server authentication, access restrictions, lookup, filtering and failures without developer credentials. |
| [Cart review](src/features/pricing/CartReview.test.tsx) and [cart server](server/cart.test.ts) | Check quantities, omissions, explicit confirmation, customer consent, connection expiry, double submission and uncertain outcomes using simulated requests. |
| [Household shopping](server/shopping-sync.test.ts) | Runs the [local SQL exercise](../supabase/tests/shopping.sql) in memory with two shoppers, another household, revoked access, retries and stale edits. |
| [Cloud persistence](server/household.test.ts) and [sync screens](src/features/sync/HouseholdSync.test.tsx) | Exercises the production migration in memory and checks reviewed imports, stale edits, refresh, offline opening and revoked access. |
| [Hosted access](server/hosted/worker.test.ts) | Checks approved identities, session expiry, revocation, rate limiting, isolated Kroger connections, callback validation and concurrent submissions using simulated services. |
| [Progress](src/app/progress.test.ts) | Checks signed goals, metric conversions, sparse seven-day trends, confirmed intake and dated adjustments. |
| [Local storage](src/data/localStorageRepository.test.ts) | Verifies dated schedules, stale edits, unreadable records and failed writes. |
| [Backup format](src/domain/backups/backup.test.ts) and [restore flow](src/features/backups/BackupView.test.tsx) | Verify round trips, remapped IDs, unchanged portions and shopping totals, invalid files, confirmation, cancellation, storage failure and recovery. |
| [Calendar](src/app/calendar.test.ts) | Checks the Chicago date, stable rotations across New Year, coverage of every recipe and 21 distinct dinners. |
| [Screen interactions](src/app/App.test.tsx) | Exercises the 14-day range, navigation, both adults, weekly edits, clock changes, fast intervals, reset and cancellation. |

The [nutrition modules](src/domain/nutrition) use exact fractions, integer arithmetic for the portion search, and explicit local dates. The [meal solver](src/domain/nutrition/household.ts) accepts a catalog and week, with an optional cancellation check before each member-day. Each complete plan supplies the servings used to calculate raw bags, shopping quantities and each member's share. The [21-day history module](src/domain/nutrition/calibration.ts) powers the [progress view](src/features/progress/ProgressView.tsx).

The [Python catalog](../reference/python/catalog.json) is the single food source. After an intentional catalog change, follow the [fixture review procedure](../docs/fixtures/README.md), run `npm run catalog` and inspect the [generated index](src/domain/catalog/generated.ts). The build rejects a stale index. Test expectations stay out of the browser bundle.

The dev and build commands prepare all [48 meal photos](../docs/web-pilot/photography.md), the local Manrope font and its license. The app loads square thumbnails for lists and larger images for portions and recipes. The build check verifies distinct photos and thumbnails for every catalog ID. Git ignores the generated files in `public/cove/` and `dist/`. The deployed Cloudflare Worker handles sign-in and grocery API requests.

See [private pilot and sync checks](../docs/web-pilot/hosting.md) for the Cloudflare deployment, current limitations and remaining work.
