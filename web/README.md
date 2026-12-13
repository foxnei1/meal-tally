# Meal Tally · Cove web pilot

[Desktop view](../docs/web-pilot/desktop.png) · [Phone view](../docs/web-pilot/phone.png) · [Next 14 days](../docs/web-pilot/upcoming.png) · [Two weeks on a phone](../docs/web-pilot/upcoming-phone.png) · [Weekly targets](../docs/web-pilot/week.png) · [Schedule editor](../docs/web-pilot/schedule.png)

## Run locally

Use Node 24 and npm. From the repository root run the following commands.

```powershell
Set-Location web
npm ci
npm run dev
```

Open the local address Vite prints. The sample uses two fictional adults in America/Chicago. Calculations run in the browser without an account, database or Python service.

On a phone, use **More** for Recipes, Schedule, Progress, Household and Backups. Today, Week, Groceries and Prep stay on the bottom bar.

## Back up or restore a household

[Backup screen](../docs/web-pilot/backups.png) · [Phone](../docs/web-pilot/backups-phone.png) · [Compare households](../docs/web-pilot/restore.png) · [Phone preview](../docs/web-pilot/restore-phone.png)

1. Save your edits or a household draft, then open **Backups**. Check the names and counts under **In this browser**. Select **Download backup** and find the timestamped JSON file in your downloads. Keep it somewhere private. Anyone with the unencrypted file can read the household’s records.
2. To test a file or move to another browser, open **Backups** there. Download a copy of its current household first if you want to keep it. Click **Choose backup** or drop one JSON file onto the file picker. Use localhost, 127.0.0.1 or HTTPS for the browser’s checksum support.
3. Review the creation time, names, record counts and planning dates. The app verifies the checksum, catalog, ingredient units, dates and household references. It recalculates three weeks and checks the grocery list before showing the preview. **Cancel** leaves your household untouched.
4. To proceed, check the replacement box and choose **Replace household**. The file replaces the entire saved household, including its draft. Meal Tally opens Today with the restored menu lead. Subsequent edits stay in this browser. Repeat the download when you want a newer copy.

The file includes personal goals and schedules, family portions, the rotation and dated swaps, prep settings, checked purchases, weights, confirmed intake and saved draft. The pilot preserves revision references on recorded intake. It keeps one active plan. Recipes, photographs and nutrition data come from the matching app catalog.

**Recovery.** If the browser cannot read its household, **Download original data** lets you keep the unreadable file before restoring a verified backup. If another tab saved changes, reload and review its household first. If the browser runs out of storage, the original stays in place. A damaged, incompatible or oversized file (over 16 MB) cannot replace the household.

## Browse recipes and swap a meal

[Recipe library](../docs/web-pilot/recipes.png) · [Phone](../docs/web-pilot/recipes-phone.png) · [Meal choices](../docs/web-pilot/swaps.png) · [Phone choices](../docs/web-pilot/swaps-phone.png) · [Swap preview](../docs/web-pilot/swap-review.png) · [Phone preview](../docs/web-pilot/swap-review-phone.png)

1. Open **Recipes** and search by dish or ingredient. Try `quinoa chicken`. Choose **Greek chicken** to view its base serving, ingredient ranges, equipment and draft directions. **Print recipe** gives you [one base serving](../docs/web-pilot/greek-chicken-base.pdf). Open the recipe from a planned meal to print [the actual batch and individual portions](../docs/web-pilot/greek-chicken-scheduled.pdf).
2. Use **Choose a date** or open **Swap meal** on a planned dish. Choose a date from the current week or either of the next two. **Meal 1**, **Snack** and **Dinner** each have their own choices. **Fits targets only** filters to recipes that meet the planner’s weekly targets.
3. Check the names under **Menu**. **Household** covers the menu lead, adults sharing this meal and family diners joining it. A fasting adult skips the meal. Adults with separate meals can change just their own menu. A food exclusion for any participating diner blocks the swap and identifies the ingredient.
4. Compare the current and proposed dishes. Expand each person’s portions and any changes to other meals. Review the week’s targets, purchases and prep bags. **Cancel preview** leaves the plan untouched. Confirm any warnings, shortfalls or changes to checked groceries before saving.
5. To undo a swap, reopen that date, menu and meal, select **Restore** and confirm the preview. Each swap affects only that date. The three-week rotation and logged intake stay intact. Household setup keeps dated selections during menu matching unless you choose **Remove dated meal swaps**.

In the sample rotation, find the Wednesday with **Salmon + greens** and preview **Greek chicken**. Both adults meet their weekly targets of 11,900 and 15,400 kcal. The chicken purchase goes from 52 to 68 oz. With separate menus on the same rotation, swapping only Adult B’s dinner brings it to 60 oz.

## Shop and prep for the week

[Grocery list](../docs/web-pilot/groceries.png) · [Phone](../docs/web-pilot/grocery-phone.png) · [Household shares](../docs/web-pilot/grocery-shares.png) · [Change review](../docs/web-pilot/shopping-review.png) · [Prep](../docs/web-pilot/meal-prep.png) · [Dinner label](../docs/web-pilot/bag-phone.png)

1. Open **Groceries**. Choose this week or one of the next two. The list covers Sunday through Saturday. It combines measured plates and family servings, including shared meals on an adult’s fast day. The bold amount is what to buy. Rows show extra quantities and pack counts where applicable. Package sizes are sample shopping increments. Check actual store sizes and whether the amount is raw, cooked or drained.
2. Select an aisle, search, or hide checked items. Open the arrow beside an item for a breakdown. Use **Household purchases** to switch to any diner’s contribution. Personal shares include their part of raw bag rounding. The household keeps any package surplus. An approximation sign marks rounded display values.
3. **Copy Markdown** and **Print list** include all aisles in the selected view, even if search or filters hide some rows. Only the household checklist has checkboxes. The local revision covers the whole saved household. Checks stay in this browser and follow the week’s Sunday date across reloads.
4. Open **Prep**. Compare **Shared dinners** with **Individual bags**. Compatible shared dinners use one raw bag per meal and serving time. The preview lists changes to the quantities needed and purchased. Choose **Use for this week** to apply it. The household default and other weeks stay intact.
5. When a checked item’s required amount, purchase amount or purchase form changes, review it before confirming. Removed items appear in the same review. Cancelling keeps the saved checks and plan. Saving clears affected checks, even when two different raw amounts round up to the same pack count.
6. Expand any grain or pulse to see its cooked quantities by day. Dinner labels show raw amounts, cooked targets and each person’s portion. Family portions are cooking estimates. The ratio follows the printed order of names. **Portions and recipe** opens the whole dish. Dinners that need no raw bag have their own list.

Print the [example shopping list](../docs/web-pilot/family-groceries.pdf) and [matching prep sheet](../docs/web-pilot/family-prep.pdf) for six fictional diners. The sheet includes a daily table and cut-out labels. Times on labels identify planned meals. Cooking schedules and timers remain unavailable. The seafood notice follows the [FDA Food Code, section 3-501.13(E)](https://www.fda.gov/media/194741/download?attachment=#page=98). Follow [FDA handling guidance](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling) and [cold storage limits](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts).

## Set up a household

[Basics](../docs/web-pilot/household.png) · [Adult profile](../docs/web-pilot/profile.png) · [Three-week review](../docs/web-pilot/review.png) · [Phone review](../docs/web-pilot/review-phone.png) · [Saved plan](../docs/web-pilot/saved-plan.png)

1. Open **Set up household** or **Household**. In [Who’s eating?](../docs/web-pilot/family-setup.png), keep one or more adult plans and add any family adults and children. Choose a time zone, a menu lead and which meals the adults share. Other adult plans can use an offset rotation for separate meals. Choose whether to combine compatible dinner portions in one prep bag.
2. For each adult plan, enter a name and replace the sample numbers. Enter maintenance calories or select **Use measurements** to estimate maintenance from age, height, weight, equation and activity. Choose **Lose**, **Maintain**, **Gain** or **Custom**. The calculation uses only the selected inputs. Warnings based on the equation and body weight require measurements.
3. Enter protein in grams or as a goal weight in pounds multiplied by grams per pound. Set the fiber minimum, daily eating window, fast, feast and refeed. Select exclusions by ingredient or food group. Only the diners eating a given meal participate in its exclusion checks.
4. For each family adult or [child](../docs/web-pilot/child-serving.png), choose the shared meals to include, an amount per dish and any exclusions. Dinner starts selected. The same amount applies to each selected meal. Children also need an age group. A parent’s fast never removes another person’s meal.
5. Review the current week and the next two. Expand **Daily meals** to see each person’s selections. **Find matching menus** checks the 21 preset daily combinations for alternatives when a week cannot be solved. It can repeat a dinner. Confirm the proposed menus and any shortfalls before saving. If conflicts remain, **Save draft** preserves the proposed profiles and menu choices separately. **Resume setup** reopens them. The active plan stays available.
6. **Household** changes the recurring defaults. **Schedule** changes the selected week. That adult’s weekly exception keeps its own complete routine until you restore the defaults or replace weekly exceptions in setup.

**Local storage and privacy.** Anyone using the same browser profile can see every saved profile and plan. [The repository](src/data/localStorageRepository.ts) saves profiles, menu choices, dated exceptions and any saved draft together in a versioned local storage record. Older two-adult records and drafts open with their original adult IDs. Saving writes the newer format. Reloading the same origin reconstructs portions from those inputs. The app checks the catalog digest, data shape and previous revision before replacing the record. Invalid data and stale writes trigger an error. Keep the same browser, host and port. Download a backup before clearing site data or closing a private session. Account access and phone synchronization are future features.

## Track progress for an adult

[Weight goals](../docs/web-pilot/goals.png) · [Chart](../docs/web-pilot/progress.png) · [Phone](../docs/web-pilot/progress-phone.png) · [Daily check-in](../docs/web-pilot/check-in.png) · [Preview a change](../docs/web-pilot/calorie-review.png)

1. In **Household**, choose an adult plan. **Lose** and **Gain** use a positive rate in lb/week or kg/week. **Maintain** starts at the maintenance estimate. **Custom** keeps your own daily average. The optional target weight appears on the chart and stays separate from the protein reference weight.
2. Save the household and open **Progress**. The adult switcher changes whose journal you see. Enter a morning weight, confirmed daily intake or both. A scheduled fast remains untracked until you confirm it. **As planned** copies today’s resolved calories and the saved revision. For earlier dates enter the actual total and confirm whether the current goal applied. Select an entry in **History** to correct or remove it.
3. On the chart, choose 7, 30 or 90 days, or all dates. Select a reading to edit it. Each average includes the readings available on that date and the preceding six calendar days. Trend change compares the first and last averages in view. Missing dates stay empty.
4. **Calorie review** needs four readings seven days apart and 21 confirmed intake days between them. Expand the missing dates to fill gaps. An older complete estimate can stay visible while you finish the latest window. **Exclude the first seven days** skips the first week of your history for this review.
5. A suggestion requires a consistent rate goal, three consecutive weekly misses in the same direction and support from the intake estimate. **Preview change** checks three upcoming weeks. **Approve change** applies the new average from next Sunday. **Cancel** preserves the plan. When changing the underlying energy or weight goal in setup, review the reset of any earlier calorie adjustments before saving.

These estimates use the simplified planning math in [`4.7](../meal_tally_technical_specification.md#47-intake-and-weight-trends-calibrationts). The [NIH Body Weight Planner](https://www.niddk.nih.gov/bwp) explains limitations and intended adult use. The chart and suggestions are for planning. Discuss medical concerns with a clinician.

Journal entries are shared within this browser profile. Saving the removal of an adult also deletes that adult’s history. Renaming an adult keeps their history. Previously saved profiles and drafts open without a write. The next save upgrades the local record to version 5 and keeps older weekly rates in their original units.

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
| [Progress](src/app/progress.test.ts) | Checks signed goals, metric conversions, sparse seven-day trends, confirmed intake and dated adjustments. |
| [Local storage](src/data/localStorageRepository.test.ts) | Verifies dated schedules, stale edits, unreadable records and failed writes. |
| [Backup format](src/domain/backups/backup.test.ts) and [restore flow](src/features/backups/BackupView.test.tsx) | Verify round trips, remapped IDs, unchanged portions and shopping totals, invalid files, confirmation, cancellation, storage failure and recovery. |
| [Calendar](src/app/calendar.test.ts) | Checks the Chicago date, stable rotations across New Year, coverage of every recipe and 21 distinct dinners. |
| [Screen interactions](src/app/App.test.tsx) | Exercises the 14-day range, navigation, both adults, weekly edits, clock changes, fast intervals, reset and cancellation. |

The [nutrition modules](src/domain/nutrition) use exact fractions, integer arithmetic for the portion search, and explicit local dates. The [meal solver](src/domain/nutrition/household.ts) accepts a catalog and week, with an optional cancellation check before each member-day. Each complete plan supplies the servings used to calculate raw bags, shopping quantities and each member's share. The [21-day history module](src/domain/nutrition/calibration.ts) powers the [progress view](src/features/progress/ProgressView.tsx).

The [Python catalog](../reference/python/catalog.json) is the single food source. After an intentional catalog change, follow the [fixture review procedure](../docs/fixtures/README.md), run `npm run catalog` and inspect the [generated index](src/domain/catalog/generated.ts). The build rejects a stale index. Test expectations stay out of the browser bundle.

The dev and build commands prepare all [48 meal photos](../docs/web-pilot/photography.md), the local Manrope font and its license. The app loads square thumbnails for lists and larger images for portions and recipes. The build check verifies distinct photos and thumbnails for every catalog ID. Git ignores the generated files in `public/cove/` and `dist/`. The static hosting configuration targets the eventual Cloudflare pilot.
