# Meal Tally — Technical Specification & Architecture Blueprint

**Version** 1.10 · Authenticated hosting pilot and Kroger cart review<br>
**Delivery** Local web app on Cloudflare, optional Supabase household sync, Android via Capacitor  
**First acceptance test** One shared week from menu selection through plating, with the shopping list reconciled to the prep sheet (§4.9).

**Confirmed pilot decisions**

* Use [Cove](docs/design/README.md), the middle design study, for web and Android.
* Use the strict and approximate tolerances in §4.3. Acknowledge any shortfall before publishing an approximate plan.
* Keep at least one adult plan. Family adults and children can join shared meals with a cooking estimate and food exclusions (§2.2).
* Each adult plan independently turns the fast, feast and refeed on or off and chooses any weekday for each. Menu sharing never copies schedule settings.
* Each adult plan also has a separate **Daily 18:6** switch. When enabled, the usual six-hour window applies unless the adult opts into an earlier breakfast on refeed day. The sample starts at noon and closes at 6 PM.
* Adults with household access share visibility of intake and weigh-ins under §5.4.
* After losing connectivity, a cloud-connected phone can view the last confirmed shopping list. Editing resumes after reconnection (§5.1).

---

## 1. Product goals

The household picks a seven-day Mediterranean menu. The cook sees measured plates and the amount for the family bowl. The household shops once, and the Sunday prep sheet accounts for every dinner. A meal swap shows its impact on everyone eating the dish before anyone commits to it.

1. **Cook once, portion differently.** Keep the shared recipe and each person's quantities separate. Explain when an exclusion or portion limit makes a shared meal impractical.
2. **Make every number traceable.** Keep ingredient sources, units, yields, targets, actual totals and shortfalls with the saved plan. Preserve earlier weeks when the catalog or a profile changes.
3. **Prove the calculations.** Build the Python reference and its small, hand-checked examples first. Port the same rules to pure TypeScript and test both against the same fixtures.
4. **Support two phones.** Start with a local planner and versioned backups. Add shared shopping, then Android reminders. A failed edit must leave the last usable plan intact.

### Pilot boundaries

Energy estimates and user-entered goals are adult planning inputs. The app makes no clinical suitability determination. It can represent a user-selected fasting schedule. It does not prescribe fasting, supplement doses or automatic calorie changes. Only reviewed cooking instructions may drive cooking alerts (§4.6). Pantry inventory, cost optimization and remote push are outside the first pilot.

---

## 2. Protocols and household rules

### 2.1 Adult plan schedules and targets

Use a Sunday–Saturday week in the household's IANA time zone. Key meals by local date and slot (`meal_1`, `snack`, `dinner` and optional personal `breakfast`). Persist each member's meal times. Daily 18:6, fast, feast and refeed are independent. [Preview the Schedule screen](docs/design/cove-schedule.png).

| Eating schedule | Week composition | Timing |
| --- | --- | --- |
| Daily 18:6 off | Existing fast, refeed and feast choices stay active | Personal meal times, no six-hour restriction |
| Daily 18:6 on | All seven days if the full fast is off | Noon–6 PM by default, including refeed and feast days |
| Daily 18:6 on with Monday fast | Four standard days, Monday fast, Tuesday refeed, Saturday feast | Sunday closes at 6 PM. No Monday meals. Tuesday opens at noon as usual. |
| Optional refeed breakfast after Monday fast | Same allocation, four Tuesday meals | Breakfast at 8 AM shortens the example gap to 38 hours. The other three times stay fixed. |

**Daily 18:6** has one local start time and no weekday picker. Set the end six hours later. The pilot supports windows ending by midnight. The sample uses noon, 3 PM and 5:30 PM for meal 1, snack and dinner. Moving the window shifts these defaults together. Validate explicit meal times in order and within the window before solving. Preserve the chosen start while disabled. Toggling timing alone keeps meal selections, fast and feast settings, daily targets and portions intact. Recheck shared bag eligibility when dinner times differ.

A full fast day has zero meal slots, zero planned calories and no protein or fiber requirement. Resume the regular window on the next eating day unless that adult explicitly selected a refeed breakfast. Display the preceding window close and next planned meal with the gap between them. In the Monday example this is 42 hours. A 6 AM Tuesday meal would be outside the noon–6 PM schedule. Never insert an early meal automatically. Use local wall times for the recurring window and elapsed instants for the gap, including time-zone transitions. Resolve ambiguous or missing clock times before generating the week. Never infer actual fasting from a schedule.

Give **Fast day** and **Feast day** separate switches and weekday pickers for each adult. Offer Sunday through Saturday. The first suggested dates are Monday and Saturday. Turning a switch off returns that date to normal allocation. Keep the last selected date in the editor and use `null` for the inactive engine input. Do not erase the other adult's choices.

Offer one optional refeed day for each adult. Store an inactive day as `null` and retain its most recent weekday. New adults start with refeed off and Tuesday suggested. Existing profiles keep their choices. Active special days must be distinct **within a single profile**. If a requested day is taken, identify the conflicting event and let the user move it. Never silently move another event. Two people can choose the same date for different roles. Count everyone eating a shared dinner, including any family servings. Omit the slot from shopping and prep only when nobody eats. Preserve all seven recipe selections.

**Refeed breakfast** adds a separate meal before Meal 1 only on the selected refeed day. Store the local time, recipe version and portion (one to four quarters of a base serving). Offer approved first-meal and snack recipes. Keep Meal 1, snack and dinner at their usual times. Include all four meals in the day's calories and nutrients, exclusions, shopping, prep, history and offline copy. The three shared menu slots keep their existing indices. Mark the fourth slot as personal breakfast and display it first. The longer window applies only on this day. Use the breakfast time as the next meal for elapsed fasting time, including across week boundaries.

Each member has a calorie goal mode (§4.1), a daily protein floor and a daily fiber floor on eating days. Accept a direct protein floor in grams or calculate it from an explicit goal weight in pounds and a user-selected grams-per-pound factor. The fiber field starts at 25 g and is editable. Show the resulting targets before solving. The same floors apply on refeed and feast days.

Fasting reminders are opt-in schedule cues only. Do not add supplements to groceries or generate dosing prompts. Supplemental magnesium has a separate upper limit from magnesium in foods, as described by the [NIH Office of Dietary Supplements](https://ods.od.nih.gov/factsheets/Magnesium-HealthProfessional/).

### 2.2 Household membership and menu selection

A login controls access. A member profile controls portions. The menu lead determines the shared menu. Switching the active profile on a phone changes the view and reminder preferences only. See §5 for what adults share.

Give each diner a stable ID. The household has one or more **adult plans** and any number of **family adults** and **children**. Choose a menu lead from the adult plans. Only adult plans use the schedule, target, intake and weigh-in features. Keep weekly overrides attached to their adult ID across name changes and remove them when that adult leaves the plan.

Maintain a **complete seven-day household menu**, including days the lead skips. The lead always uses this menu. Store each other adult plan's own selections for the slots its mode requires.

| Mode | Meal 1 and snack | Dinner |
| --- | --- | --- |
| `household` | Household menu | Household menu |
| `dinner_only` | Member menu | Household menu |
| `independent` | Member menu | Member menu |

A shared slot means the same template version. Portions and eating times remain personal. Select the source, apply the member's schedule, then validate the active diners' exclusions (§4.4). A fasting lead can still choose Monday's dinner for their partner.

The household chooses `individual` bags or `shared_dinner` bags. Only compatible servings of the same shared dinner can go into one bag. Each label shows the diners and their cooked plating targets.

### 2.3 Family portions

For each family adult or child, select one or more household meal slots, exclusions and a cooking estimate from ¼ to 2 original recipe servings in quarter steps. Check exclusions at every selected slot, including days when all adults with plans are fasting. Apply the estimate to each base ingredient quantity independently of the adult portion calculation.

For children aged 1–2, 3–5, 6–12 and 13–17, show the [USDA lunch and supper program minimums](https://foodbuyingguide.fns.usda.gov/Content/TablesFBG/Chart4B_FBG_CACFP_Meal_Pattern_for_Children_and_Adults_Lunch_and_Supper.pdf) by food group as a reference. A parent selects the cooking estimate. Never infer a child's diet target or a recipe multiplier from age.

For each shared dish, sum the measured plates and family bowl once. Show the total, the bowl and each selectable plate or cooking estimate. Use the same servings for yield conversion, prep and shopping. In the [Greek chicken test](web/src/app/family.test.ts), 6 oz and 8 oz measured plates plus 9 oz for the bowl require 23 oz cooked and 29 oz raw in one bag. See the [family walkthrough](web/README.md#cook-one-dinner-for-the-family).

---

## 3. System architecture and proposed repository layout

### 3.1 Patterns from Turn Tally

| Layer | Turn Tally precedent | `meal-tally` Equivalent |
| :--- | :--- | :--- |
| **Docs & Validation** | `docs/concept.md`, `roadmap.md`, `stress-test-*.md` | `docs/concept.md`, `roadmap.md`, `nutrition-stress-test.md`, `android-capacitor.md` |
| **Reference Engine** | Historical `rotation_engine_v4.py` and `pytest` | `reference/python/meal_engine.py` + `catalog.json` + `pytest` bounds tests |
| **Pure TS Domain** | `web/src/domain/rotation/` + `backups/backup.ts` | `web/src/domain/nutrition/` + `catalog/` + `notifications/` + `backups/backup.ts` |
| **Persistence** | `RotationRepository` (`localStorage` / `supabase`) | `MealPlanRepository` (`localStorage` / `supabase`) |
| **App Composition** | `ConfiguredApp.tsx`, `App.tsx`, `useTurnTally.ts` | `ConfiguredApp.tsx`, `App.tsx`, `useMealPlanner.ts` |
| **Native Mobile** | *(Web only)* | `web/capacitor.config.ts`, `web/android/`, `web/src/native/notifications.ts` |
| **Tooling & CI** | Vite, Vitest, Oxlint, Wrangler, GitHub Actions | Identical toolchain + Capacitor sync check in `.github/workflows/ci.yml` |

Meal Tally treats the Python fixtures as a maintained contract. The catalog has one canonical source in `reference/python/catalog.json`. Generate the TypeScript catalog from it and fail CI on stale output. Keep all nutrition calculations in the domain layer and I/O in adapters.

### 3.2 Directory tree

```text
meal-tally/
├── .github/
│   └── workflows/
│       └── ci.yml                       # pytest + oxlint + tsc + vitest + vite build + hosting check
├── pyproject.toml                       # Python reference engine & pytest configuration
├── docs/
│   ├── concept.md                       # Nutrition math, zig-zag solver, scaling invariants
│   ├── roadmap.md                       # One-week proof and five milestones
│   ├── nutrition-stress-test.md         # Extreme biometrics, couple mismatches, rounding drift
│   ├── supabase-backend.md              # Household auth, schema, RLS design
│   └── android-capacitor.md             # Play Store Internal Testing & notification channels
├── reference/
│   └── python/
│       ├── catalog.json                 # Canonical Mediterranean ingredients & meal templates
│       ├── meal_engine.py               # Single-member & multi-member household solver
│       └── tests/
│           ├── test_meal_engine.py      # Deterministic unit tests + exported JSON parity fixtures
│           ├── test_nutrition_bounds.py # Stress tests across 100+ individual & couple profiles
│           └── fixtures/                # Golden JSON outputs verified by Vitest
├── supabase/
│   ├── config.toml
│   ├── tests/                           # Membership, isolation and concurrent edits
│   └── migrations/
│       ├── 0001_household_meal_plans.sql
│       └── 0002_intake_weigh_ins_and_notifications.sql
└── web/
    ├── .env.example
    ├── .oxlintrc.json
    ├── capacitor.config.ts              # Milestone 5 Capacitor config (webDir: "dist")
    ├── package.json
    ├── vite.config.ts
    ├── vitest.config.ts
    ├── wrangler.jsonc                   # Cloudflare deployment config
    ├── android/                         # Generated Capacitor Android project (Milestone 5)
    ├── scripts/
    │   └── check-hosting.mjs
    └── src/
        ├── main.tsx
        ├── index.css
        ├── components/
        │   └── PageShell.tsx
        ├── app/
        │   ├── ConfiguredApp.tsx        # Selects localStorage vs. Supabase repository via env
        │   ├── App.tsx                  # Primary navigation shell & active member switcher
        │   └── useMealPlanner.ts        # State hook bridging pure domain engine & repository
        ├── data/
        │   ├── MealPlanRepository.ts    # Persistence contract
        │   ├── localStorageRepository.ts
        │   └── supabaseRepository.ts
        ├── domain/
        │   ├── catalog/
        │   │   ├── ingredients.ts       # Generated nutrient data, units, sources and yields
        │   │   └── meals.ts             # Generated Tier A-D and refeed templates
        │   ├── nutrition/
        │   │   ├── types.ts             # Biometrics, ProtocolConfig, DayPlan, HouseholdWeekPlan
        │   │   ├── tdee.ts              # Mifflin-St Jeor + input validation and warnings
        │   │   ├── zigzag.ts            # 7-day calorie distribution solver
        │   │   ├── scaler.ts            # Role-based discrete portion solver
        │   │   ├── household.ts         # Multi-member menu sync & aggregation
        │   │   ├── grocery.ts           # Raw-to-cooked yield + store-unit rounding + aisle grouping
        │   │   ├── sousVide.ts          # Labels, handling notices and verified schedules
        │   │   ├── calibration.ts       # Confirmed intake and 21-day estimate
        │   │   └── *.test.ts            # Vitest unit + Python fixture parity tests
        │   ├── notifications/
        │   │   ├── scheduleBuilder.ts   # Pure function mapping HouseholdWeekPlan -> ScheduledAlert[]
        │   │   └── scheduleBuilder.test.ts
        │   └── backups/
        │       ├── backup.ts            # Versioned JSON export/import validation
        │       └── backup.test.ts
        ├── native/
        │   └── notifications.ts         # Thin Capacitor LocalNotifications adapter (no-op on web)
        ├── features/
        │   ├── accounts/                # Household sign-in, adult invite, member switcher
        │   ├── profile/                 # Biometrics, goals, fasting & sync-mode setup
        │   ├── planner/                 # 7-day zig-zag chart, daily cards, 1-click swaps, personal fast and feast controls
        │   ├── grocery/                 # Combined & per-person Sunday checklist, copy/print
        │   ├── prep/                    # Bag labels, handling notices and eligible timers
        │   ├── library/                 # Browse Tier A-D catalog, custom meals, allergen exclusions
        │   ├── progress/                # Daily journal, moving averages and 21-day review
        │   ├── notifications/           # Per-member notification toggles, times, quiet hours
        │   └── backups/                 # Export/import JSON snapshots
        └── test/
            ├── setup.ts
            └── profiles.ts              # Shared test personas (solo & mismatched couple fixtures)
```

---

## 4. Calculation rules and acceptance examples

Both engines take explicit inputs. Reading the clock, fetching recipes and assigning database IDs happen outside the calculation. For the same versioned inputs, both engines must return the same quantities, explanations and ordering.

### 4.1 Energy budget and warnings (`tdee.ts`)

Use the Mifflin–St Jeor estimate with current weight in kg, height in cm and age in years.

$$
\mathrm{BMR}=10w_{\rm kg}+6.25h_{\rm cm}-5a+s,\qquad
s=\begin{cases}5&\text{male}\\-161&\text{female}\end{cases}
$$

$$
T=\mathrm{TDEE}=\mathrm{BMR}\times m,\qquad m\in\{1.2,1.375,1.55,1.725\}
$$

Select exactly one budget source. A saved, inactive goal never changes the result.

| Mode | Input | Weekly budget before rounding |
| --- | --- | --- |
| `loss_rate` | Requested loss $r>0$ in lb/week | $7T-3500r$ |
| `maintain` | Use estimated or entered maintenance | $7T$ |
| `gain_rate` | Requested gain $r>0$ in lb/week | $7T+3500r$ |
| `manual_average` | Daily average $A>0$ across **all seven days** | $7A$ |

In the web app, accept either a user-entered maintenance estimate or measurements for all four modes. Display rates in the selected units and retain the original rate when switching units. Map a zero weekly loss in older profiles to maintenance. A target weight is optional. When starting and target weights are both known, validate their direction for loss and gain. Keep the protein reference weight independent. Add seven times the approved daily adjustment in effect on that week’s Sunday before rounding. A new weigh-in never changes the starting weight or energy inputs.

Reject missing or nonfinite inputs, nonpositive measurements, unsupported activity factors, ages below 18 and nonpositive expenditure or budgets. Convert pounds using 0.45359237 kg/lb and inches using 2.54 cm/in. Use exact decimal or rational arithmetic through allocation. Round the weekly budget once to whole kcal, nearest with ties up, to obtain $B$. Derive the displayed average from $B/7$. The 3,500 kcal/lb rule is a planning approximation with [known limitations over time](https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/nih-body-weight-planner).

Use review thresholds of 1,200 kcal for the female equation and 1,500 kcal for the male equation. These are product warnings. They cannot certify a plan as safe. Report the affected member, dates, values and thresholds. Evaluate the weekly average and each eating day's target and resolved total separately. Recheck the resolved weekly average too. A zero-calorie scheduled fast is excluded from the daily check only.

* `LOW_AVERAGE` or `LOW_EATING_DAY` when the respective value falls below the threshold.
* `HIGH_IMPLIED_LOSS` when $(7T-B)/3500$ exceeds 1% of current body weight in pounds per week, including manual mode.
* `FAST_WITH_LOW_AVERAGE` when a long fast coincides with a low weekly average.

Show warnings before confirmation. Never silently change a goal. Invalid input prevents a solve. A warning does not disappear when a solver finds a numerical match.

### 4.2 Seven-day allocation (`zigzag.ts`)

Let $F$, $H$ and $R$ indicate an active full fast, feast and refeed respectively. Each is 1 when enabled and 0 otherwise. With a feast, use the smaller of $T$ and $0.24B$ unless a positive override no greater than $T$ is supplied. Require a positive budget for the remaining eating days. Without a feast, ignore the override and reserve zero calories. The week then includes one more standard day.

$$
C_{\rm std}=\frac{B-HC_{\rm feast}}{7-F-H+0.25R},\qquad
C_{\rm refeed}=1.25C_{\rm std},\qquad C_{\rm fast}=0
$$

Assign the refeed multiplier only when $R=1$. With $R=0$, divide the budget remaining after the feast equally across the standard days. Only the feast has the TDEE cap. Compute unrounded targets first. Floor each to whole kcal, then distribute the remaining units one at a time in descending fractional-remainder order. Break ties chronologically with the feast last among equal remainders. Skip the fast and any feast increment exceeding $T$. Reject allocations with a zero eating-day target.

**Allocation invariant** — each member’s seven integer targets sum to their own $B$ exactly. After a switch or date change, recalculate that member’s whole week. Keep the other member’s targets and menu intact. Rebuild household groceries and bags from the new portions. Portion tolerances apply only after allocation.

**Low-budget regression test.** With $B=8376$, $T=2200$ and a Saturday feast, expect Sunday through Saturday targets of `[1213, 0, 1516, 1213, 1212, 1212, 2010]` with a Monday fast and `[1019, 1019, 1273, 1019, 1018, 1018, 2010]` without one. Both trigger `LOW_AVERAGE`. Only the first triggers `FAST_WITH_LOW_AVERAGE`. Reserve this case for testing warnings.

### 4.3 Discrete portions and solver outcomes (`scaler.ts`)

Every ingredient version records a stable ID, nutrient source, edible state (raw, cooked or drained), reference quantity and unit, energy, protein, fiber, allergen tags and any required conversions. Record yield and package size separately with their sources. Reject ambiguous units, missing nutrient values and incompatible raw/cooked bases. Never mix raw nutrient densities with cooked plating weights.

Every meal template defines a stable ID and version, eligible slots, a catalog tier (A–D) and ingredient lines. Tier filters narrow the swap list. Every candidate must still pass exclusions and portion checks. Each line adds a stable ID, role, `baseQty`, `minQty`, `maxQty` and `stepSize`. Fixed lines use the same minimum, maximum and base with no step.

| Role | Permitted quantities | Example |
| --- | --- | --- |
| `fixed` | One quantity | 3 eggs |
| `protein_lever` | Finite steps | ½ oz cooked chicken |
| `carb_lever` | Finite steps | ¼ cup rice or exactly ⅓ cup beans |
| `fat_lever` | Finite steps | ½ tsp oil or ¼ avocado |

Store quantities as integer counts of rational units. Each lever has $q=\min+k\cdot\mathrm{step}$ for integer $k\ge0$, a positive step, nonnegative minimum and finite maximum. Base and maximum must be on that grid. Sum exact nutrient contributions before rounding each day's energy to whole kcal and protein and fiber to milligrams, nearest with ties up. Use these values in comparisons and sum the daily kcal for the week. Display rounding never feeds back into the solver.

**Hard rules** include exclusions, active slots, shared recipe identity, fixed quantities, bounds, units and grids. Never relax these. Given a fixed menu, search both above and below base quantities. The meal slots for a day are solved together.

| Member-week result | Every eating day | Absolute weekly energy error | User action |
| --- | --- | --- | --- |
| `optimal` | Both floors met, energy error ≤15 kcal | ≤105 kcal | Preview and confirm |
| `approximate` | Protein ≥95% and fiber ≥88% of the configured floors, energy error ≤50 kcal | ≤2.5% of $B$ | Show every miss and require explicit acceptance |
| `infeasible` | No complete week satisfies the allowed bounds | — | Explain what failed and offer a swap or goal review |

Try the strict band first. The approved second band allows 22 g for a 25 g fiber target. It is a tolerance for a disclosed shortfall. Never report it as meeting the goal. Compare percentages by cross multiplication. Fast days must stay exactly zero in both bands.

**Personal meal limits in the web planner.** When enabled, start with editable limits of 1,000 kcal per main meal and 500 kcal per snack. Enforce the limit on the exact calories of each whole sitting after scaling, including repeat servings. Enforce it during generation, recalculation and swaps. A separate breakfast has the main meal limit. These settings have no effect on family serving estimates.

**Smaller snacks in catalog m1a.2.** When the lowest regular amount for the entire sitting exceeds the enabled snack limit, use the catalog’s `smallerPortion` for that diner if present. Substitute 20 g of dry oats per serving for the parfait or 20 g of pitted dates per serving for the orange yogurt. Keep the almond range and all energy and nutrient checks. Apply this rule consistently in candidate selection, weekly repair and final calculations. Uncapped meals, family estimates, separate breakfasts and frozen history retain their original quantities.

If a daily target reaches the capacity of two meals and one snack plus any configured breakfast, seek the closest feasible total within 50 kcal of that capacity. Use the best achievable capped total in the weekly comparison for that day. Preserve the original daily targets, weekly goal and signed differences. Display planned and target totals. Flag a weekly meal-limit shortfall only when the original weekly goal exceeds the planned total by more than 105 kcal. Use that same threshold for the estimated gap shown in profile settings. Retain the usual nutrient floors and review rules for approximate plans. For larger gaps, accept the shortfall for a loss goal or a custom goal with an explicit lower target weight. For those same larger gaps, require acknowledgment for maintenance, gain and other custom goals. Keep the existing low-intake checks and recheck implied loss against the planned totals. If no menu fits, keep the saved plan and offer regeneration.

**Reference search**

1. Enumerate legal daily portions in stable slot and line-ID order. Prune branches only when remaining bounds prove they cannot improve the result. A greedy pass may seed the search.
2. Within each band retain the best candidate for each achieved daily kcal. Combine days by cumulative kcal, retaining the best partial plan per total. Filter by the weekly limit. This lets one day's rounding offset another's without hiding a large daily miss.
3. Within a band minimize, in order, total protein shortfall in mg, total fiber shortfall in mg, sum of absolute daily kcal errors, absolute weekly kcal error, and total steps moved from base. For remaining ties prefer more carb-lever steps on refeed day, then more fat-lever steps on feast day, then the lexicographically smallest chronological quantity vector. For equal partial totals the weekly comparison can wait until the end.
4. Return targets, achieved values, signed deviations (actual minus target) and binding constraints by member and date. Use specific reasons such as `PROTEIN_MAX`, `FIXED_ENERGY_EXCESS` or `WEEKLY_DRIFT` when proven. Include the closest achievable bound when known. A cancelled or interrupted search returns `search_incomplete` with no publishable result. Only a completed search can establish numerical infeasibility.

### 4.4 Household resolution (`household.ts`)

`solveHouseholdWeek(weekStart, settings, members, householdMenu, memberMenus, catalog)` produces a preview and per-member results. The input includes stable IDs, versions, schedule exceptions and exclusions. Require one lead from the household.

1. Resolve the template sources from §2.2. Apply each person's schedule independently. Missing required selections produce `MISSING_SLOT` with a person, date and slot. No silent substitutions.
2. For each slot, check the diner's exclusions before scaling. For shared slots use the union of all participating diners' exclusions. Check every component, including sauces. Unknown allergen data for a relevant restriction blocks the recipe. Return `EXCLUSION_CONFLICT` and list compatible swaps, if any. Catalog tags cannot verify cross-contact in a kitchen.
3. Solve each person's week against those templates. A member's failure blocks household publication. Keep successful previews visible. Offer an explicit alternative recipe or a change of sharing mode and rerun before confirmation.
4. Rebuild groceries and prep only from the same complete candidate. A shared swap updates every diner using that slot. An independent swap leaves other menus unchanged. Show the list of changed purchases and checks before committing a new revision (§5.3).

A lead change preserves the household menu. A mode change preserves personal selections for later reuse. A failed edit leaves the published week and its shopping state untouched.

**Dated swaps in the web pilot.** The [recipe library](web/README.md#browse-recipes-and-swap-a-meal) covers the current calendar week and the next two. Store at most one recipe ID per household-local date, menu source (household or individual adult ID) and meal slot. Apply these selections after resolving the three-week rotation and each adult’s offset, including during menu matching. Restoring the underlying recipe removes that selection. Recalculate the week before committing the change. Preserve previously recorded intake and keep family quantities separate from adult nutrition targets.

**Meal regeneration in the web pilot, Milestone 3B.1.** The [planner](web/README.md#regenerate-a-meal-plan) offers portion recalculation with the same dishes, a replacement for seven selected dates or a repeating three-week rotation. When a household edit blocks planning, **Find matching menus** favors keeping existing dishes while searching up to 3,780 daily combinations across 48 recipes. Honor exclusions, sharing modes, schedules and each adult’s targets. Keep dated swaps by default. Resolve rotation choices first, then dated menu overrides and finally manual swaps. Preserve explicit weekly fast-day overrides when a household default changes. A week with only a time override inherits the new fast day.

Try strict targets with one serving per meal first. With second servings enabled, allow one additional identical serving of Meal 1 or Snack per eating adult per day at that meal’s usual time. Apply all ingredient bounds and steps to each serving. Sum both servings before computing nutrients, plate quantities, prep and purchases. Show the adult, date, dish and count in the preview. Dinner and family servings keep their existing rules. Recheck the whole week with the exact solver. Disclose shortfalls under §4.3 and require confirmation before saving. Block infeasible plans and keep the active plan unchanged until the user saves.

### 4.5 Plating, bags and shopping (`grocery.ts`)

Work from resolved servings in this order.

1. **Plate.** Keep each diner's cooked weight $w_i$. Convert to an unrounded raw requirement $w_i/y_i$, where the catalog yield $y_i$ is in $(0,1]$ for these proteins.
2. **Group.** Individual bags contain one serving. Shared bags require a shared dinner with the same date, serving time, recipe component, protein, preparation and yield. Separate incompatible portions. Preserve each diner's cooked target on the label. Evaluate cooking guidance for the resulting bag in §4.6.
3. **Round per bag.** For a bag with amounts in ounces, use $R=\lceil 2\sum_i(w_i/y_i)\rceil/2$. Never round a shared serving separately first.
4. **Shop.** Sum rounded bags and other raw needs by canonical ingredient and purchase unit. Convert dry or drained amounts with catalog-specific factors. For package size $p$, buy $\lceil R_{\rm total}/p\rceil$ packages. Record required quantity, purchase quantity and surplus separately. When package size is unknown, show the required amount in its base unit.
5. **Reconcile.** Purchases must cover every bag. Attribute each bag's rounded weight proportionally to unrounded shares and display store surplus once at household level. Do not add surplus to macros. If actual cooked yield differs, a shared label also shows the intended split as a ratio.

For two 5 oz cooked portions at 80% yield, individual bags need 6.5 oz each (13 oz total). One shared bag needs 12.5 oz. Changing bagging mode recalculates the shopping list, even if portions stay the same.

**Pricing in the web pilot.** [Store settings](web/README.md#price-the-grocery-list) apply to household purchases. A selected product defines a usable quantity, compatible unit and pricing basis. Convert the summed requirement from step 4 once. Round up to whole packs for fixed packages or charge proportionally for goods sold by amount. Round each line to cents and sum priced lines. Keep personal shares and nutrition targets unchanged.

Compare the whole basket against the selected Sunday’s override or the usual weekly budget. Count priced items and show the unchecked amount separately. A partial basket shows a subtotal. Only compare full costs for a swap when both baskets have complete coverage. Review affected checks before changing the purchased product, package or quantity.

Manual prices persist with the household. [Kroger matches](web/README.md#connect-kroger) are specific to store and shopping method. Read compatible package sizes and distinguish weight pricing, counts and multipacks. Label approximate usable amounts. A user correction takes precedence over suggestions and survives subsequent price checks. Confirm cooked and drained quantities when the label gives only net weight. Use a lower advertised promotion only when selected.

Fetch saved matches automatically for the active grocery week or swap preview. Combine duplicate product IDs and limit concurrent lookups to three. Recheck before expiry during active use. Pause in hidden or idle tabs and offline. Resume on return and retry transient failures with a delay. Expired quotes, unavailable products and missing prices remain unpriced until refreshed or manually priced. Price updates preserve checked purchases, quantities and product selections.

The local pilot calls the [Kroger pricing function](supabase/README.md) through its same-origin server. A dedicated pricing token authorizes that server. Kroger credentials and OAuth tokens stay in the Edge Function runtime. Requests cover store lookup, product search and selected product refresh. Household records stay in the browser. The hosted pilot requires an approved shopper session before using this service.

**Kroger cart.** Build the [cart review](web/README.md#review-a-kroger-cart) from the household week and existing store matches. Skip checked purchases. Sum package counts by verified UPC. Show weighted, unmatched, out-of-stock and unconfirmed items separately. Let shoppers choose pickup or delivery and adjust quantities without changing the plan. Require customer authorization and explicit confirmation of the current list before sending UPCs, positive integer counts and the chosen modality. Never retry an uncertain write automatically. Checkout remains with Kroger. Keep customer authorization, selections for this transfer and transfer results out of backups and saved household data.

**Checkout comparison.** Show both distinct products and the sum of selected package counts. Compare shopper-entered checkout figures against eligible packages at current prices, with separate rows for quantity, regular subtotal, savings and net before fees and tax. Leave unavailable amounts unknown. Flag shortages, extra whole packs, repeated matches and inconsistent sizes. Preserve the shopper’s selections until they change them. Keep comparison inputs in the open dialog only. [Walkthrough](web/README.md#compare-with-kroger).

### 4.6 Prep sheet and safety checks (`sousVide.ts`)

Always generate weights, labels and ingredient-specific handling notices. Keep cooking instructions separate from nutrition data.

**Recipe directions.** Keep ordered steps, equipment and review status in a [separate versioned record](reference/python/recipes.json) for each meal. Bind each ingredient to the step that first uses it. Show base quantities in the library and resolved quantities for the current diners when opening or printing a scheduled meal. Explain what to prepare together and when to separate portions. Include cues for unfamiliar techniques. Label draft methods clearly. Directions that start with cooked meat or seafood cannot authorize a raw-bag cooking schedule or timer. See the [kitchen booklet](docs/library/recipes.pdf).

* For vacuum-packed fish, set `requiresFishBotulismWarning` on every affected bag and show the notice on screen and in print. For fish labeled to stay frozen until use, remove it from reduced-oxygen packaging **before** refrigerator thawing. Cite [FDA Food Code §3-501.13(E)](https://www.fda.gov/media/194741/download?attachment=#page=98). Do not imply a refrigerator-temperature exception.
* A cooking schedule requires a reviewed source, version, food and cut, thickness range, bag arrangement, initial state, temperature, duration and handling conditions. Match every applicable condition, including shared-bag geometry. A bath setting alone does not establish the internal temperature. Link to [FDA consumer food handling guidance](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling).
* Without a matching reviewed schedule, display `NO_VERIFIED_SCHEDULE`, omit time and temperature instructions and suppress the corresponding timer. Never infer a frozen duration from a fresh one. The pilot starts with weights and labels available even if no schedules have been reviewed.

### 4.7 Intake and weight trends (`calibration.ts`)

Store one optional weight and intake record per adult plan and household date. Save weights in pounds, convert at display time, and record the rate goal that applied on the weigh-in date. For past dates ask the user to confirm that the goal applied. Use positive values for intended loss, zero for maintenance and negative values for intended gain. Custom averages have no explicit rate. Correcting a weight preserves the earlier goal unless the user changes it.

Plot the recorded weight and mean of available readings over the seven calendar days ending on each weigh-in. Show the number of readings and the change between the first and last visible averages. Leave gaps for days without readings. Keep this descriptive trend separate from the four weekly measurements used for the intake estimate.

A day starts untracked. An adult can confirm `as_planned` (copy that date's resolved kcal from a specific published revision), `adjusted` or `replaced` (enter the actual total), or `untracked` (no value). A confirmed zero is valid. A missing entry, including a scheduled fast, stays unknown. Replanning never rewrites confirmed intake.

For an estimate use four morning weights on dates $d,d+7,d+14,d+21$ and 21 confirmed daily totals from $d$ through $d+20$. Use household calendar dates. Select the latest complete window and label its dates. Include the first interval by default. Excluding the first week requires five weekly readings in total. Use readings 2–5 and the corresponding 21 days of intake. Never interpolate missing days. Show the trend and identify missing inputs while the estimate is unavailable.

$$
\Delta w=w_{d+21}-w_d\quad\text{(lb)},\qquad
T_{\rm estimated}=\frac{\sum_{i=0}^{20} C_{d+i}-3500\Delta w}{21}
$$

For a synthetic example, 42,000 confirmed kcal and a change from 180 to 177 lb give 2,500 kcal/day. Only prompt on a window ending at the latest scheduled weigh-in. Compare each interval's loss (start minus end) with its saved rate goal. Show a review prompt only when all three differ from the same target by more than 0.5 lb/week in the same direction. Suppress the prompt for a missing or changed target. Show uncertainty and require a separate explicit edit for future goals. No automatic adjustments.

The local pilot searches daily endpoints, starting with the most recent reading. An earlier complete window may supply an estimate. To offer a change, the newest reading must be less than seven days old and all readings in its complete window must carry the same rate as the current goal. Suppress suggestions after reaching the weight target or while a previous adjustment is newer than the start of the window.

For the pilot, subtract 500 times the signed weekly loss goal from estimated maintenance. Compare that average with the active plan. Require this difference to agree in direction with the three weekly misses. Round its magnitude down to a 25 kcal/day step and cap the step at 100 kcal/day. Skip suggestions for nonpositive estimates, proposed averages under 1,500 kcal, loss goals above 2 lb/week or gain goals above 1 lb/week. These are pilot limits on suggestions and make no determination of individual suitability.

Show the projected budgets and fit for three weeks starting next Sunday. Block approval on an infeasible menu or warnings for that adult. Require acceptance of any shortfalls. Approval saves a dated adjustment for that adult only. Keep this week, the other adults and all logged history unchanged. Editing the underlying energy or weight goal resets the adjustment after household review. See the [progress walkthrough](web/README.md#track-progress-for-an-adult).

### 4.8 Verification matrix

Use hand-calculated cases alongside generated stress tests. Both languages consume the same versioned catalog and inputs. Use stable ASCII IDs, integer or rational values, sorted keys and deterministic array order for golden JSON. Exclude runtime timestamps and generated IDs. Fixture updates require an explained diff.

The [version 1 fixture guide](docs/fixtures/README.md) describes the data format, units, replay commands and review process. The [manifest](reference/python/tests/fixtures/manifest.json) identifies each operation and the exact catalog used to calculate the examples.

| Test | Required evidence |
| --- | --- |
| Budget | Both goal modes, independent fast and feast switches, all weekday choices, same-person collisions, TDEE cap, override rejection, tied remainders and nonpositive budgets. Zero allocation drift. |
| Daily schedule | Independent 18:6 toggles, one window on all eating days, full fast precedence, meal order and boundaries, gaps crossing weeks and daylight saving changes. Changing timing alone preserves nutrition. |
| Portions | Compare the optimized solver with exhaustive enumeration on tiny catalogs. Cover every band boundary, competing levers, exact thirds, fixed portions and interrupted searches. |
| Household | Lead fast with an eating partner, inverse case, shared dinner only, independent swaps, unknown allergens and a conflict that blocks publication. |
| Prep | Both bag modes, yield of 1, incompatible preparations, missing package sizes and one combined shopping total. Missing cooking evidence suppresses timers. |
| Calibration | Weight loss, gain, no change, insufficient endpoints, optional first-week exclusion, a missing fast confirmation and a meal edit after logging. |
| Stress | At least 100 single profiles and 25 mismatched pairs across the original 5 ft–6 ft 6 in, 115–320 lb and 0.5–2 lb/week ranges. Include manual budgets and extreme pairings. Report counts by outcome and reason. |

Require success on independently known feasible cases and the expected reasons on known impossible cases. Verify every returned plan against the constraints independently of the solver. A matrix that simply rejects every profile fails. Record runtime and search size for the slowest cases before expanding the catalog.

### 4.9 Worked acceptance week

Start this test at the allocation step. The synthetic nutrient values make the expected results easy to verify by hand. Use them only as test data.

Both adults choose manual averages, the Saturday feast and the same dinner every eating day. Assume compatible preparations and identical dinner times. A is the lead and skips Monday. B eats all week, including the Monday selections A entered.

| Member | TDEE | Average | Budget | Sun | Mon | Tue | Wed | Thu | Fri | Sat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 2,450 | 1,700 | 11,900 | 1,800 | 0 | 2,250 | 1,800 | 1,800 | 1,800 | 2,450 |
| B | 2,900 | 2,200 | 15,400 | 2,000 | 2,000 | 2,500 | 2,000 | 2,000 | 2,000 | 2,900 |

* Fixed items across the day total 1,300 kcal on standard days, 1,750 on Tuesday and 1,950 on Saturday. Each eating day includes 70 g protein and 25 g fiber from those items.
* Dinner has a cooked protein lever from 4 to 8 oz, base 5 oz, with 25 kcal and 4 g protein per ½ oz. A separate carb lever adds 50 kcal per step, from 0 to 12 steps, base 0. Both add zero fiber and the carb lever adds zero protein. No other adjustments are possible.
* A requires 110 g protein and B requires 126 g. Both require 25 g fiber. With the §4.3 tie-breaks, A receives 5 oz plus 5 carb steps on all six eating days. B receives 7 oz plus 7 carb steps on standard days, 8 on Tuesday and 12 on Saturday. Both achieve `optimal` with zero daily drift.
* At 80% yield, six shared dinners use 15 oz raw each. B's solo Monday bag uses 9 oz. **Shared mode requires 7 bags and 99 oz. Individual mode requires 13 bags and 102 oz.** In 4 oz purchase increments the totals are 100 and 104 oz respectively. Both modes plate 79 oz cooked.
* Repeat with a single-member copy of A's week. Cap A's Sunday protein at 4½ oz and set its base to that maximum. A can reach 106 g and come within 25 kcal. Expect `approximate`. Cap it at 4 oz with a matching base and the maximum is 102 g, below 95% of 110 g. Expect `infeasible`, reason `PROTEIN_MAX`, with the previous week still usable.

---

## 5. Persistence, access and two-phone shopping

### 5.1 Repository contract (`MealPlanRepository.ts`)

**Hosted accounts, Milestones 3A–4E.** The [Cloudflare Worker](web/server/hosted/worker.ts) verifies the login through Supabase Auth and checks membership in the database. A verified account without membership can start its own cloud plan. A pending invitation requires a decision before creating a separate plan. New invitees verify an email code and review sharing before joining. Returning users sign in through Supabase Auth email links with PKCE. Each login has its own server session and Kroger authorization. All hosted grocery and sync calls require a current session. Owners can switch between a browser copy and the cloud plan. Invited adults start on the cloud plan with their linked adult profile. The browser copy remains on the trusted device after sign-out. **Sync devices** connects to a separate household with database membership checks. Existing plans require review and confirmation before upload. See the [deployment guide](docs/web-pilot/hosting.md#sync-devices).

**Implementation stages.** The [3A migration](supabase/migrations/20261213224123_household_sync.sql) stores the current household as a versioned document and merges independent single-item checks under a row lock. The [3B migration](supabase/migrations/20261214004517_household_invitations.sql) binds an invitation to an adult plan and a verified account. Seven-day invitations support code resends, explicit acceptance and revocation. The [4E migration](supabase/migrations/20261216034651_account_onboarding.sql) creates a private household, first plan and owner membership in one transaction. Each account can belong to at most one household. Ownership transfer and further normalization remain future work.

**Milestones 3C and 3D.** A [trusted browser](docs/web-pilot/hosting.md#offline-viewing) can reopen the last three confirmed weeks read-only until the current session expires. Visible clients wait for change notifications after a membership and version check. A notification prompts an authenticated read. The [weekly plan migration](supabase/migrations/20261214053533_weekly_plan_history.sql) saves resolved weeks in the same transaction as the associated edit. Week start and household revision identify a version. The archive includes named plate amounts, targets, grocery quantities and check state, prep bags and the catalog digest. Each new confirmed “As planned” entry retains its original revision. Existing entries from before this feature may have only a calorie total and revision number.

Both adapters support loading a household and week, saving settings, publishing a preview against an expected revision, setting one grocery item's checked state, recording intake and weight, and validated backup import/export. Every mutation returns the committed value or a typed validation, access, conflict or connection error. The UI retains unsuccessful drafts for review.

| Mode | Behavior |
| --- | --- |
| Local | With no Supabase configuration or in explicit local mode, store one versioned household in the browser. Persist plan and shopping changes together. Identify the browser as the only copy until backed up. |
| Connected | Use Supabase Auth through the same-origin Worker. Keep access and refresh tokens in server-side sessions. Subscribe to authorized changes. Refresh authoritative rows on open, resume and reconnect. Treat subscription messages as hints. |
| Disconnected from cloud | Show the last confirmed copy for the signed-in account and household, its timestamp and a read-only banner. With no cached copy show unavailable. Recheck access before refreshing. |

A partial cloud configuration is a setup error. Never switch to a different local household on a network failure. Clear account caches and pending reminders on sign-out, account switch or confirmed access denial. A disconnected phone cannot learn of a remote revocation until it reconnects. Cloud editing requires connectivity during the pilot. Cache the web app shell for offline reopening after the first successful load.

### 5.2 PostgreSQL records and identity

Use UUID primary keys unless a composite key is specified. Require household foreign keys on all child data. Constrain all member references by the pair `(household_id, member_id)` and plan references by `(household_id, plan_id)`, backed by matching unique constraints on the parents. A valid ID from another household must fail.

| Record | Fields and constraints |
| --- | --- |
| `households` | `id`, name, time zone, bagging mode, menu lead, settings revision. The lead references a member in this household. A household may be empty during setup. |
| `household_users` | Primary key `(household_id, auth_user_id)`, user references Supabase Auth, role `owner` or `adult`. Preserve at least one owner. |
| `household_invites` | Household, intended account, single-use token digest, expiry, creator, acceptance and revocation times. Only authorized server operations can consume an invite. |
| `members` | ID, household, display name, sync mode, versioned biometrics and goal configuration, exclusions, personal `daily_18_6` switch and `window_start`, fast, feast and refeed switches and preferred weekdays, optional breakfast, optional meal and snack limits, meal times and profile revision. Use the household's lead reference as the single source of truth. |
| `custom_ingredients`, `custom_meals` | Household, stable catalog ID, version, source and typed content (§4.3). Edits append versions. Old plans retain their resolved data. |
| `weekly_plans` | ID, household, Sunday start, revision, author, created time, engine and catalog versions, frozen planning inputs, household and member menus, resolved results and warnings, acceptance, prep and grocery quantities. Unique `(household_id, week_start_date, revision)`. |
| `week_heads` | Primary key `(household_id, week_start_date)` and pointer to the published plan for that household and date. One current revision per week. |
| `grocery_checks` | Primary key `(household_id, plan_id, item_key)`, checked boolean, row version, updater and timestamp. Item keys identify an ingredient and purchase form in that plan. |
| `weigh_ins` | Unique household, member and local date. Positive weight in pounds, optional notes. Corrections replace that day's reading. |
| `daily_intake` | Same unique daily key, status, confirmed kcal or null, optional source plan ID and recorded time. `as_planned` must reference a published plan containing that member and date. Require null kcal for `untracked` and a nonnegative total for every confirmed day. |
| `notification_preferences` | Unique household, member and installation ID. Quiet hours (default 9:30 PM–6 AM), enabled categories, times and lead minutes. Device permissions stay local. |

Keep raw intake logs, weigh-in history and notification credentials out of weekly snapshots. Retain exact selected template versions, ingredient conversions and computed targets so snapshots remain readable without rerunning the current solver.

### 5.3 Revision and conflict rules

**Publish a week.** Make a draft from the current revision. In one transaction check the expected head and relevant input versions, insert the immutable plan and its initial checks, then move the head. Competing first publications use the same uniqueness protection. Reject a stale draft with `PLAN_CONFLICT`, keep it available for comparison and reload the current week. Do not overwrite another phone's plan.

**Carry forward shopping.** During publication, read the latest checks under the same transaction lock used by check updates. Carry a check only when the item key, required quantity, purchase form and purchase quantity are unchanged. New and changed items start unchecked. Show changed or removed checked items for review. Keep their old state on the previous revision.

**Check an item.** Send `setChecked(planId, itemKey, desiredValue, expectedItemVersion)`. Verify the plan is still current, then atomically update only that item. Changes to different items must both survive. An already satisfied value is a successful retry. A stale version with a different current value returns `ITEM_CONFLICT` and the latest row. Never replay a blind toggle. A stale plan returns `PLAN_CONFLICT`.

**Reconnect.** After a lost response, reload the current head and affected rows before retrying. A failed connection never marks an unconfirmed edit as saved. When a new plan is published, discard older subscription events and refresh that plan's groceries and reminders.

**Two-phone acceptance test.** Label the test protein in §4.9 “chicken” and the carb “rice.” On revision 1, phone A checks chicken while phone B checks rice. Both devices must show both checks after refresh. Publish the change from shared to individual bags. The chicken purchase increases from 100 to 104 oz and resets to unchecked. Unchanged rice stays checked. An update sent from revision 1 must return `PLAN_CONFLICT` and leave revision 2 unchanged.

### 5.4 Account permissions and row-level security

Prefer separate adult logins for attribution. A single shared login remains available to the pilot and represents one actor. Adults with household access can see household profiles, planning inputs, plans, intake and weigh-ins. Show this disclosure before joining or recording health data. A profile switch provides no privacy boundary. Private records would require separate ownership rules before extending this model beyond a consenting household.

* **Owner and adult** can edit menus, member planning data, recipes, shopping, intake and weights. Both may publish through the revision checks. Only the owner manages invitations, removes access, changes ownership or replaces a household from backup. Installation preferences are managed from the active device.
* **Membership** uses a dedicated read policy on `household_users` limited to `auth_user_id = (select auth.uid())`. Deny direct client membership writes. Bootstrap household and first owner atomically. Use authorized, expiring, single-use invitations bound to the intended account. Acceptance creates an adult membership. A separate owner action is required to transfer ownership.
* **Household data** uses `households.id` on the parent and `household_id` on child tables against that user's membership rows. Apply row-level security to all exposed tables, restrict grants to needed operations, check old and new row scope on updates and prohibit direct changes to published snapshots. Enforce ownership and transaction rules on the server. Follow [Supabase's policy guidance](https://supabase.com/docs/guides/database/postgres/row-level-security#avoid-recursive-policies).
* **Access tests** cover anonymous, owner, second adult, removed adult and another household. Deny self-enrollment, role escalation, changing a row's household, cross-household member references, and unauthorized reads, writes and subscriptions. Recheck access after removal with an existing session.

### 5.5 Backups and migration

Export a versioned JSON document with household planning data, historical revisions, checks, intake and weights. Mark it as sensitive. Exclude credentials, access grants, invitations, device IDs and pending notifications. Validate schema, units, references, date ranges, duplicate keys and supported versions before showing an import preview. Confirm replacement explicitly. Import atomically with remapped IDs, preserving destination access. A failed import leaves the current household unchanged. Use this same path to move a local pilot into an authenticated household.

**Local pilot.** The [version 1 backup](web/src/domain/backups/backup.ts) carries a version 6 household record, UTC creation time, sensitive flag and SHA-256 checksum. Restore also accepts version 5 records. The file is unencrypted. It includes the saved setup draft, budgets, manual prices, package settings and store and product selections. It excludes live quotes and credentials. The local adapter records the current household revision and the original calorie and revision values for confirmed intake. Backups include saved weekly results and remap their diner references with the rest of the plan. Remap individual IDs consistently across active settings, the draft, logs, schedule exceptions and dated swaps. For a cloud restore, the owner must explicitly match each existing account link and active invitation to a distinct imported adult. Reuse the destination IDs for these matches only. Never infer matches from names or import permissions from files.

During preview, recalculate the three visible weeks in the incoming household’s time zone and reconcile current checks. Require a compatible catalog. At confirmation, check the local date and destination revision again before replacing one browser record. Advance the revision beyond both the incoming and destination revisions. For recovery from unreadable data, permit replacement only while the original stored text matches the copy seen at startup. See the [local walkthrough](web/README.md#back-up-or-restore-a-household).

---

## 6. Core views and user flows

Follow the [Cove screen references](docs/design/design-studies.pdf) for typography, color and interaction states. Use Manrope, the sea-blue summary header, compact meal rows and the labeled controls for each adult's schedule. The Today ring represents the distribution of planned energy across meals. On fast days, replace the ring with the no-meals state.

1. **Household and profiles.** Choose lead, time zone and bagging. Configure personal sync mode, schedule, goals and exclusions. Preview estimated expenditure, the next meal after a fast, daily targets and warnings.
2. **Planner.** Switch members on a seven-day chart with target and achieved calories, protein and fiber. A fasting adult’s row shows **Full fast**, zero calories and no dish or photo. Keep the household meal available to participating diners. Preview a personal schedule change or a compatible tier swap. Explain affected diners, changed purchases and any blocked publication. Confirm only after reviewing the full household result.
3. **Grocery list.** Group purchases by aisle. Switch between household purchases and each person's contribution. Show required amount, package count, surplus, revision and sync state. Provide touch-friendly item checks, Copy Markdown and Print.
4. **Prep sheet.** Show labels, raw bag totals, cooked plating weights and batch grain quantities. Preview either bagging mode and any purchase differences. Include handling notices on printed sheets and only matching reviewed schedules.
5. **Library.** Search Tier A–D recipes. Show nutritional basis, ingredient versions, exclusions and valid portions. Open and print step-by-step directions from the library or a scheduled meal (§4.6). Seeded exclusions work from the first pilot. The later custom editor validates a new version before saving it.
6. **Intake and weigh-ins.** Confirm today's intake or enter an adjusted total, record morning weights and view the trend. Show missing dates and the inputs behind any estimate. Editing goals opens a future-week preview.
7. **Notifications.** Preview a member's upcoming schedule and suppressed reminders. Configure category toggles, local times, lead times and quiet hours on the active installation.
8. **Account and backups.** Sign in, manage invitations, review household visibility, export a backup or preview a validated restore.

---

## 7. Android distribution and reminders

### 7.1 Capacitor packaging

Wrap `web/dist` with `@capacitor/core`, `@capacitor/cli` and `@capacitor/android`. Use `@capacitor/local-notifications` for device reminders. Share the React views and TypeScript domain. Use a mobile bottom bar with Plan, Grocery, Prep, Weigh-In and More. Keep native scheduling behind a thin adapter with a web preview.

### 7.2 Local scheduling

Build the next seven days of alerts from confirmed plans, the active member, installation preferences, the household time zone and an explicit current instant. Skip dates without a published plan. Use stable IDs per member, installation, local date, category and event. Cancel obsolete alerts and reconcile on launch, resume, plan refresh, preference change, time-zone change and member switch.

Scheduled reminders can fire offline. A disconnected device can still show an older revision until it reconnects. Display the last refresh time and never rely on a notification as a food-safety control. A missed or suppressed cooking alert must not be sent late.

### 7.3 Categories

| Category | Android channel | Behavior |
| --- | --- | --- |
| Grocery | `grocery_reminders` | Sunday 8 AM, open the active list |
| Prep | `prep_reminders` | Sunday 1 PM, open the bag labels and grain totals |
| Cooking | `kitchen_timers` | For a matched schedule only, prompt preheat at meal time minus duration and preheat buffer. Prompt bag placement separately at meal time minus duration. |
| Meal preview | `daily_plan` | 10:30 AM on eating days, skip if all meals have passed |
| Fasting schedule | `fasting_cues` | Opt-in, based on confirmed start and end times, with no dosing advice |
| Weigh-in | `weigh_in` | User-selected weekly morning, default Sunday 7 AM |

All categories obey quiet hours, including windows that cross midnight. Skip alerts in quiet hours. Keep private values out of lock-screen copy. Request notification permission on first enablement where required. A denial leaves the planner usable and marks reminders unavailable.

### 7.4 Two-device distribution

Start with the signed APK on the [authenticated Android download page](https://meal-tally.turntally-family.workers.dev/android). Verify installation, updates, permission denial, offline delivery, reconnection and cancellation of stale reminders on both phones. Evaluate remote push in Phase 2. Repeat the device tests with a Play-signed installation through Google Play Internal Testing in Phase 3.

---

## 8. Verification pipeline (`.github/workflows/ci.yml`)

Add each check when its component lands and keep it on every subsequent push and pull request.

1. **Reference** — run `pytest reference/python/tests`, the §4.8 matrix and a clean fixture-regeneration diff. Keep independently calculated expectations outside the generator.
2. **Web** — run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `node scripts/check-hosting.mjs` in `web/`. Include Python parity, backup round trips, failed restores and planner-to-prep reconciliation.
3. **Cloud** — rebuild a disposable database from migrations. Test §5.4 access rules, simultaneous checkmarks, conflicting edits, stale revisions, check carry-forward and reconnect after a lost response. Exercise both repository adapters against their common contract.
4. **Android** — run schedule tests with a fixed clock, overnight quiet hours, date changes, missing schedules and member switches. Run `npx cap sync android` and a debug build. Keep signing and real-device delivery as release checks.

---

## 9. Implementation roadmap

The [three-phase release roadmap](docs/roadmap.md) determines delivery order. The original milestone numbers below identify the work and its tests. Phase 1 covers direct Android distribution, Phase 2 covers remaining product work including Milestone 6, and Phase 3 covers Play distribution.

Milestone 0 is a short proof before the original five milestones. Its purpose is to find the first meal the household cannot practically portion, buy or prepare.

| Milestone | Deliverable | Exit criteria |
| --- | --- | --- |
| **0. Prove one week** | Small Python calculation, the synthetic week in §4.9 and 10–15 representative meals with sources and units. Produce a printable week, shopping list and labels. | Reproduce both bag totals and all three outcomes. Walk through one real household week with both testers, including a swap and a solo dinner. Reconcile every purchase to portions and record any impractical quantities. Keep personal data out of committed fixtures. |
| **1. Reference engine and catalog** | Complete the Tier A–D seed catalog, bounded solver, exclusion checks, yield conversions and versioned fixtures. | Pass §4.8, including independent feasible and impossible cases. Review the slowest searches and all unexpected failures. |
| **2. Local web pilot** | Vite, React, TypeScript, local repository, planner, groceries, prep, validated backups and Cloudflare hosting. | Match Python fixtures. A household can plan, swap, print, reload and restore the same week without changing totals. Verify family servings alongside measured plates. Block unsafe substitutions and unreviewed cooking instructions. |
| **3. Household sync and tracking** | Supabase migrations, authentication, adult invites, plan revisions, shared checks, offline viewing, intake and weigh-ins. | Both phones retain concurrent shopping changes. Stale edits are recoverable. Access tests pass. A complete 21-day example yields the expected estimate and an incomplete one explains the missing inputs. |
| **4. Custom library and family preferences** | Versioned ingredient and recipe editor, recipe imports, household dish ratings and preference-aware weekly menus. | Changes apply to future drafts. Historical quantities and logged intake stay fixed. An incompatible shared recipe cannot be published. See the Milestone 4 progress below. |
| **5. Android** | Capacitor project, six notification categories, preference controls and signed internal test release. | Complete §7.4 on both devices. Missing cooking evidence suppresses timers. A replacement plan cancels stale alerts after refresh. |
| **6. Recipe variety and custom imports · Proposed** | Phase 2, before Play. Make custom recipes easier to find, add cuisine filters and more dishes, and help people import drafts from their own AI chats. | A tester can find a new cuisine, add a family recipe and review an AI draft. Unknown foods stay in draft. Verify available swaps, grocery totals and unchanged saved weeks on both phones. See the [rollout and trial recipes](docs/recipe-expansion/README.md). |

### Milestone 3 delivery

* **3C · Offline viewing and live updates.** Available in the [hosted pilot](docs/web-pilot/hosting.md#offline-viewing). Offline storage is optional per device. Session and membership checks resume on reconnection.
* **3D · Plan history and progress.** Open [Plan history](web/README.md#plan-history) to browse saved weeks or follow a confirmed intake entry to its original portions. [Tests](web/src/data/history.test.ts) cover full and incomplete 21-day reviews, backups and offline copies.

### Milestone 4 progress

* **4A · Load new recipes · Delivered.** [Add, copy or import a recipe](web/README.md#household-recipes-and-ratings). Review the batch yield, quantities, preparation states, adjustable portions, tags, exclusions and instructions. Drafts stay outside the planner. Swaps and generation use the latest approved version. Previously scheduled meals and saved weeks keep the version they used. Ingredients currently come from the 54-food catalog. Adding new nutrition records remains future work.
* **4B · Rate dishes · Delivered.** [Family ratings](docs/web-pilot/family-stars.png) show a one-to-five-star vote for each participating member and the average of submitted scores. An adult can enter or change feedback for a child. Scores follow the dish across edits and travel with household sync and backups.

* **4B.1 · Meal limits and optional refeed · Delivered.** [Configure meal sizes and a separate refeed breakfast](web/README.md#meal-limits-and-refeed-breakfast). [Tests](web/src/app/mealLimits.test.ts) cover personal caps, weight-goal warnings, meal timing, exclusions, saved weeks and backups.

* **4C · Family favorites and suggested swaps · Delivered.** [Generate a week or rotation](web/README.md#family-favorites-and-variety) using each meal’s participants. Ratings default on per preview. The planner ranks feasible menus by those diners’ submitted votes, reduces the score for recent repeats with overlapping diners and gives unrated approved household dishes a chance. Exclusions, meal limits, scheduled breakfast and nutrition checks still apply. Manual swaps stay date-specific. [Tests](web/src/app/preferences.test.ts) cover split votes, skipped meals, weekly exceptions, separate menus, versioned recipes and a favorite that one diner cannot eat.

* **4D · Stabilization · Delivered.** The [review findings](docs/milestone-review.md) and [verification report](docs/stabilization.md) cover conflict downloads, reviewed restore links, stored portions, schedule rollover, meal limits, progress, recipe imports and weekly repair. Run the [targeted tests](docs/fuzzing.md) before release. Verify concurrent edits and offline recovery on two phones.

* **4E · Accounts and onboarding · Delivered.** [Self-service registration](docs/web-pilot/hosting.md#registration-and-account-management) uses verified email links. New accounts can create a household or join by invitation. Adults can leave and owners retain the shared plan. Deleting a sole owner's account deletes the cloud household and all its saved weeks. See the [two-phone checks](docs/web-pilot/two-phone-testing.md).

**Next on the roadmap**

* **5 · Android distribution and reminders · Pilot build ready.** The [Android guide](docs/android-capacitor.md) covers the signed APK and App Bundle, verified links, notification settings and seven-day schedule. Complete the installed-app checks on both phones in Phase 1. Google Play Internal Testing follows in Phase 3. Cooking alerts remain unavailable without verified schedules.
* **6 · Recipe variety and custom imports · Phase 2.** Use the [catalog review](docs/review/receipe_review.md) and [trial recipes](docs/recipe-expansion/README.md#current-catalog-review) during the Android pilot. Test preparation for unequal portions and optional meal limits. Verify that existing plans, history and backups survive a catalog upgrade before adding dishes or ingredients. Use household feedback to choose cuisines and build on the editor, import review and approval flow from 4A.
