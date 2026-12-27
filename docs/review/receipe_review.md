# Recipe List Review

**Scope:** All 48 meals and 54 ingredients across [`reference/python/catalog.json`](../../reference/python/catalog.json), [`reference/python/recipes.json`](../../reference/python/recipes.json), [`docs/library/recipes.py`](../library/recipes.py), [`web/src/features/library/RecipeDetails.tsx`](../../web/src/features/library/RecipeDetails.tsx), and [`web/src/features/library/RecipePrint.tsx`](../../web/src/features/library/RecipePrint.tsx).

## Summary & Baseline Checks

- **Schema & test suite:** All 19 tests in [`reference/python/tests/test_catalog.py`](../../reference/python/tests/test_catalog.py) pass. Every meal ingredient is accounted for once in `recipes.json`, and all 48 meals appear across the three sample weekly rotations.
- **Nutrition & allergen metadata:** Spot-checked USDA SR Legacy FDC entries, `gPerUnit` conversions, cooked yields, and allergen tags (`wheat`, `milk`, `egg`, `fish`, `shellfish`, `tree_nuts`, `sesame`) are accurate and consistent.
  - *Note:* `oats` carries no `wheat` tag, which is technically accurate for pure oats, though worth a cross-contact note if households use `wheat` as a gluten proxy.

---

## 1. Culinary & Scaling Viability Issues

### Missing oven temperatures
- **`chicken_tray`**, **`steak_tagliata`**, and **`eggplant_pasta`** (`recipes.json`) all instruct the cook to *roast* or *bake* without specifying an oven temperature (e.g., 425°F / 220°C for roasting wedges/eggplant, 375–400°F for baking pasta).
- **`stuffed_pepper`** instructs to *broil* without rack-position guidance.

### Broken ratios & techniques
- **`tahini_oats` ("Banana tahini breakfast bites"):** `recipes.json` cooks the oats with water *first*, then mixes wet oatmeal into 1 mashed banana, 20 g tahini, and 10 g chia. At `oats = 30 g` (minimum lever), this yields loose porridge rather than scoopable bites (the steps acknowledge *"If they slump, serve in a bowl"*). Stirring **dry rolled oats** directly into the mashed banana, tahini, and chia and chilling produces actual no-bake bites.
- **`tortilla` ("Spanish potato tortilla"):** `catalog.json` scales raw potato up to **400 g** (+ 60 g onion = 460 g solids) bound by only **3 eggs** (150 g). That ratio will not bind into a sliceable omelet/tortilla; capping potatoes around 250–300 g (or serving excess potatoes alongside) is much more viable. Cooking a thick boiled-potato tortilla covered on the stovetop without flipping or broiling also risks scorching the bottom before the center sets to 160°F.
- **`mushroom_oats` ("Savory mushroom oats"):** Step 2 browns 150 g sliced mushrooms (which immediately absorb the full 1 tsp oil) with garlic and spinach; Step 3 then says *"Cook the eggs in the same nonstick pan"* (while `tools` only lists `"Saucepan and skillet"`). Cooking eggs dry over garlic/mushroom fond causes sticking and scorching unless the pan is wiped or half the oil is reserved.
- **`strawberry_toast` ("Strawberry ricotta French toast"):** Step 2 beats 2 eggs with ground cinnamon and no liquid. Pure egg does not soak into 3 slices of whole wheat bread (forming a scrambled-egg crust) and causes cinnamon to clump; whisking in 1–2 tbsp water resolves both while staying within the "water is the only extra ingredient" rule.
- **`shakshuka` ("Chickpea shakshuka"):** Uses **180 g raw tomato** (~1 medium tomato), simmered uncovered, as the sauce base for 100 g pepper + 40 g onion + 100–175 g chickpeas + **3 poached eggs**. Increasing tomato to ~250–300 g (or explicitly adding water before making egg wells) makes poaching far more reliable.
- **`brunch` ("Weekend egg plate"):** Lists `"toaster"` in `tools` and instructs *"Cut the pita into triangles and toast until the edges crisp."* Cutting pita before putting it in a slot toaster drops small triangles into the bottom; toast the pita whole first, then cut.

### Scorching & sticking risk at minimum oil (`1 tsp`)
- **`lemon` ("Lemon chicken"):** Cooking 5 g *finely grated* garlic in 1 tsp oil scorches almost instantly. Mincing gently on low heat (or whisking garlic into the lemon juice raw) avoids bitter burnt garlic.
- **`shawarma` ("Shawarma chicken tabbouleh"):** Blooming 2 g crushed cumin + 2 g paprika (~2 full tsp dry spice) in 1 tsp oil forms a dry paste that burns rapidly.
- **`chicken_tray` & `steak_tagliata`:** At `oil = 1 tsp` and `potato = 400 g`, roasting 400 g raw potato wedges (plus 185 g peppers/onions in `chicken_tray`, or using only **½ tsp** oil on the potatoes in `steak_tagliata`) will stick badly without parchment paper.
- **`eggplant_pasta`:** Roasting 120 g raw eggplant cubes in 1 tsp oil dries out the eggplant unless roasted hot on parchment or misted/covered.

### Vessel & stuffing volume mismatches
*(Some are already mitigated by "serve extra alongside", but remain worth noting.)*
- **`date_boats`:** 45 g pitted Medjool dates is ~2 dates, which hold only ~15–20 g ricotta—leaving ~85% of the 120 g ricotta loose on the plate.
- **`stuffed_pepper`:** 180 g seeded red pepper (~1 large bell pepper) receives 465–640 g (~3–4 cups) of lentil/quinoa/tomato filling; most filling ends up outside the pepper.
- **`oat_snack`:** ~625 g (~3 cups) of yogurt, cooked oats, and banana will not fit in a standard glass (needs a bowl or large jar).
- **`basil_toast`:** 130 g ricotta + 150 g diced tomato (~1.5 cups wet topping) on 2 slices of toast (64 g total) has no *"serve extra alongside"* note (unlike `tuna_toast` and `pita`).

---

## 2. Multi-Diner Portioning Conflicts ("Cook Once, Portion Differently")

Meal Tally scales `oil` (`1–4 tsp` = 40–160 kcal) and carbs (`100–350 g` grain / `150–400 g` potato) independently per adult under a ±15 kcal strict daily tolerance. Several shared dinner recipes pool scaled levers into a single batch so individual portions cannot be recovered accurately:

- **Scaled `oil` pooled in a shared skillet, tray, or bowl (15 Tier D dinners):**
  `pepper`, `greek`, `shrimp`, `steak`, `herb`, `shawarma`, `chicken_pasta`, `chicken_tray`, `chicken_caponata`, `shrimp_saganaki`, `shrimp_pasta`, `steak_tahini`, `tuna_pasta`, `eggplant_pasta`, and `bean_skillet`.
  - If Adult A is assigned `1 tsp` oil and Adult B `4 tsp` oil, cooking all `5 tsp` together and splitting evenly gives each diner `2.5 tsp` (±60 kcal error, 4× the strict tolerance).
  - Similarly, **`lemon`** and **`salmon`** combine fixed `lemon` (15 g/person) with scaled `oil` (1–4 tsp/person) without explicitly instructing separate dressings per diner.
  - *Recommended kitchen fix:* Sauté/roast shared vegetables using only the shared minimum (1 tsp per diner), and drizzle each diner's remaining oil directly onto their plate.
- **`salmon_potato`:** Step 1 says *"Weigh potatoes raw, keeping each person's portion separate. Cut into even bite-size chunks. Cover with water and simmer..."* while listing one `"Saucepan, colander and bowl"`. Loose potato chunks cannot stay separate in one boiling saucepan/colander, and Step 2 folds them into a single bowl with the dressing.
- **`bean_skillet`:** Scales both `beans` (125–300 g) and `oil` (1–4 tsp) together with fixed tomato and spinach in one `"Small lidded skillet"` with eggs cracked on top. With two adults at different targets, this requires separate skillets.
- **`shawarma`:** Step 1 mixes scaled `bulgur` (100–350 g) with fixed tabbouleh vegetables in one batch, and Step 4 tosses scaled `chicken` (4–9 oz) with scaled spiced `oil` (1–4 tsp) before plating.

---

## 3. Contradictions, Missing Steps/Tools & Broken References

### `catalog.json` `serving` blurbs vs. `recipes.json`
| Meal ID | Issue |
| --- | --- |
| `basil_toast` | `serving` describes *"peppery garlic lentils and spinach"*, but there is **no pepper** of any kind in the ingredients. |
| `pita` | `serving` mentions *"a drizzle of oil"* at the end, whereas `recipes.json` uses all 1 tsp oil to wilt spinach and cook the eggs. |
| `shrimp` | `serving` says *"Spoon garlic shrimp and sweet peppers over rice"*, whereas `recipes.json` never cooks or tosses the shrimp with garlic. |
| `orange_chia` | Named *"Orange pistachio muesli"*, but `recipes.json` boils the oats in water like porridge rather than soaking raw oats. |

### Missing preparation & reheating instructions
- **Raw eggs assumed already hard-cooked:** `lentil` and `egg_toast` list `egg` as `state: "raw"` and omit a saucepan from `tools`, yet jump straight to *"Peel ... fully hard-cooked eggs."*
- **No warming/reheating step for pre-cooked proteins & grains:** All warm Tier D dinners start from `state: "cooked"` meat, seafood, and grains without clarifying whether to serve freshly cooked/warm or reheat chilled meal-prep components (e.g., `shrimp_saganaki` turns cooked shrimp into sauce *off the heat*; `lemon`, `steak`, and `chicken_tray` lay sliced cooked meat straight onto cooked grains/veg).

### Broken safety-guidance references in the Web UI
- `frittata`, `tortilla`, and `strawberry_toast` instruct *"Check the center with a food thermometer using the egg dish guidance"*, and `eggplant_pasta` says *"Follow the casserole guidance for the center."*
- Those safety links exist in the PDF booklet footer ([`docs/library/recipes.py`](../library/recipes.py)), but **are missing from [`RecipeDetails.tsx`](../../web/src/features/library/RecipeDetails.tsx) and [`RecipePrint.tsx`](../../web/src/features/library/RecipePrint.tsx)**, and the target temperatures (160°F for egg dishes, 165°F for casseroles) are never displayed in the web app.

### Incomplete `tools` lists in `recipes.json`
| Meal ID(s) | Listed `tools` | Missing tool(s) used in steps |
| --- | --- | --- |
| `shawarma` | Mixing bowls, fork and whisk | Small pan/skillet (Step 3) |
| `eggplant_pasta` | Sheet pan and small baking dishes | Skillet (Step 2), grater (Step 4), food thermometer |
| `tortilla` | Saucepan and small lidded skillet | Toaster (Step 4), food thermometer |
| `lentil`, `egg_toast` | Mixing bowl and fork / Toaster and fork | Saucepan (to hard-cook raw eggs) |
| `berry`, `orange_chia`, `tahini_oats`, `orange_crunch` | Bowl + spoon/fork/knife | Saucepan or microwave-safe bowl (inconsistent with `pear_oats` & `oat_snack`) |
| `pear_oats`, `mushroom_oats`, `lemon` | Various | Grater (and `mushroom_oats` omits "nonstick" from skillet) |
| `frittata`, `strawberry_toast` | Various | Food thermometer |

### Edible-portion weighing inconsistencies
- `date_boats` explicitly notes *"Remove the pit before weighing"*, whereas `orange_chia` and `orange_crunch` do not (USDA FDC 168191 is pitted weight).
- The same clarification would help for olives (`olive_cottage`, `chicken_caponata`, `salmon_potato`, `tuna_pasta`) when bought unpitted.

---

## 4. Planner Meal-Limit & Practical Grocery Edge Cases

- **Two Tier C snacks exceed the default 500 kcal snack limit at every portion size** (spec §4.3):
  - **`oat_snack` ("Banana oat parfait"):** **578 min** / 636 base / 752 max kcal.
  - **`orange_crunch` ("Orange and almond yogurt"):** **506 min** / 564 base / 679 max kcal.
  - *(Also **`tuna_pita`** has a 1,056 kcal base vs. the 1,000 kcal default main-meal limit, though its 933 kcal minimum still fits.)*
- **Tuna can-size waste:** `tuna` pack size is `110 g` drained (one standard can). `tuna_pita` requires `130 g` (forcing a second can open for 20 g), and `tuna_pasta` steps `80–160 g` by 20 g (base `120 g`, never landing on `110 g` for a solo diner).
- **Heavy 1 g minimum on raw spices:** `1 g` dried oregano (~1 full tsp) rubbed onto a single cold cottage cheese bowl (`olive_cottage`) and `1 g` raw paprika (~½ tsp) dusted on 2 slices of toast (`egg_toast`) are noticeably strong for a single serving.

---

## Suggested Fix Tiers

1. **Low-churn text & UI pass (no solver/fixture changes):**
   - Add oven temperatures, fix `tools` lists, add hard-cooking instructions for raw eggs in `lentil`/`egg_toast`, add reheating cues for pre-cooked proteins/grains, clarify per-diner oil drizzling / separation in shared dinners, fix `tahini_oats` (dry oats) / `strawberry_toast` (splash of water) / `brunch` (toast pita before cutting) / `mushroom_oats` (reserve oil or wipe pan) / `lemon` (minced garlic), and fix the `serving` blurbs in `catalog.json`.
   - Surface the FDA/FoodSafety.gov links (and 160°F / 165°F guidance) in `RecipeDetails.tsx` and `RecipePrint.tsx`.
2. **Catalog & portion tuning pass (requires `npm run catalog` + fixture/test updates):**
   - Adjust `oat_snack` and `orange_crunch` minimums below 500 kcal so they remain selectable under default snack limits.
   - Cap `tortilla` potatoes at 250–300 g (or adjust egg count), increase `shakshuka` tomato to 250–300 g, and align `tuna_pita` / `tuna_pasta` with the 110 g can increment where practical.
