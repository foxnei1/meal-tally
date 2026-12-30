# Meal Tally — Mediterranean Cuisine Alignment & Step-by-Step Kitchen Simulation Review

**Date:** December 29, 2026\
**Scope:** All **48 built-in recipes** and **54 ingredients** in [`reference/python/catalog.json`](../../reference/python/catalog.json) (`m1a.2`) and [`reference/python/recipes.json`](../../reference/python/recipes.json) (`1.2`), cross-checked against Web/Android rendering in [`web/src/features/library/RecipeMethod.tsx`](../../web/src/features/library/RecipeMethod.tsx), [`RecipeDetails.tsx`](../../web/src/features/library/RecipeDetails.tsx), [`RecipePrint.tsx`](../../web/src/features/library/RecipePrint.tsx), and the printable booklet in [`docs/library/recipes.py`](../library/recipes.py).\
**Simulator:** Reproducible Python step-by-step kitchen simulator at [`docs/review/kitchen_simulator.py`](kitchen_simulator.py) (zero external dependencies; read-only against the catalog and recipes).\
**No recipe or catalog files were modified during this review.**

---

## Executive Summary

1. **Mediterranean Cuisine Alignment — Average `75.6 / 100` (`3.83 / 5.0`):**
   - **29 of 48 recipes (60.4%)** are **Authentic (5/5: 20)** or **Strong (4/5: 9)** Mediterranean dishes — anchored by genuinely regional Greek, Italian/Sicilian, Spanish, Levantine, and North African preparations (`shakshuka`, `tuna_toast`, `shawarma`, `shrimp_saganaki`, `tuna_pasta`, `eggplant_pasta`, `salmon_potato`, `pea_dip`, `bean_dip`, `tortilla`, `lentil`, `frittata`, `basil_toast`, `salmon_citrus`).
   - **19 of 48 recipes (39.6%)** fall into **Mediterranean-Adjacent (3/5: 11)**, **Weak / Generic Fitness (2/5: 7)**, or **Off-Cuisine (1/5: 1 — `banana`)**. While nutritionally aligned with the Mediterranean *dietary pattern* (whole foods, no butter or added sugars), they lack Mediterranean *culinary identity* — driven primarily by American **2% cottage cheese** (`banana`, `pear_cottage`, `olive_cottage`, `mezze`), **oatmeal/chia parfaits** (`berry`, `oat_snack`, `tahini_oats`, `pear_oats`, `mushroom_oats`, `orange_chia`, `orange_crunch`), **brown-rice / quinoa macro bowls** (`lemon`, `salmon`, `pepper`, `greek`, `herb`, `steak`, `chicken_caponata`), and **California/American brunch plates** (`brunch`, `egg_toast`, `strawberry_toast`).
   - **Tier breakdown:** Dinners are strongest (**Tier D: 83.4/100**), followed by hearty first meals (**Tier B: 76.8/100**) and everyday first meals (**Tier A: 74.8/100**); snacks are the weakest (**Tier C: 62.4/100**).

2. **Step-by-Step Kitchen Simulation — `0` Blockers, `29` High, `76` Medium, `148` Low findings:**
   - **What improved since the prior [`receipe_review.md`](receipe_review.md):** Every catalog ingredient is accounted for (`0` unused ingredients), all 3 bake/roast recipes now specify oven temperatures (`425°F / 220°C` and `375°F / 190°C`), `stuffed_pepper` includes broiling rack guidance, `tahini_oats` uses dry ready-to-eat oats, `strawberry_toast` adds water to the egg-cinnamon bath, `brunch` toasts pita whole before cutting, `mushroom_oats` reserves oil and wipes the skillet, `frittata`/`tortilla`/`strawberry_toast`/`eggplant_pasta` specify exact thermometer targets (`160°F`/`165°F`), and `RecipeMethod.tsx` surfaces FDA/FoodSafety.gov links in the app.
   - **What still breaks or stalls a real cook walking through the steps:**
     - **6 recipe-specific execution bugs (High):** `salmon_potato` tells the cook to spoon dressing that Step 2 already 100% mixed into the salad; `olive_cottage` calls bread *"toast"* without ever instructing to toast it; `lemon` and `salmon` instruct steaming broccoli in a lidded skillet without adding water; `lentil` and `egg_toast` hard-boil eggs in the shell *"until yolks are firm"* with zero simmer time; `orange_chia` and `tahini_oats` refrigerate with no chill duration (hiding overnight prep); `mezze`, `lentil`, `tuna_pita`, and `pea_dip` ask for warm pita with zero heating appliance in `tools`.
     - **Pre-cooked grocery gap (High/Medium):** 17 Tier D dinners assume warm/cooked meat or seafood (`chicken`, `salmon`, `steak`, `shrimp`) even though Meal Tally's shopping list converts them into **raw** purchases via yield factors (`0.78–0.82`), yet no recipe provides a raw-to-cooked method or safe minimum internal temperature (`165°F` poultry / `145°F` fish, shrimp, beef). Similarly, 30 recipes assume pre-cooked grains or legumes without preparation guidance, and 3 Tier D bowls (`greek`, `salmon_citrus`, `herb`) list no heating vessel for reheating chilled meal-prep components.
     - **Missing heat levels & cook times (Medium/Low):** 15 recipes omit stovetop burner heat levels (`low` / `medium-low` / `medium`), 3 omit dry-toasting heat levels, 0 of 4 oven dishes include estimated roast/bake/broil durations, and 22 recipes omit all thermal time estimates.
     - **App vs. PDF food safety parity (Medium/Low):** `pita` and `brunch` cook beaten/mixed eggs without a `160°F (71°C)` thermometer check (contradicting `RecipeMethod.tsx`'s top banner), and `RecipeMethod.tsx` omits the FDA §3-501.13 E vacuum-pack salmon thawing warning that `recipes.py` prints in the PDF booklet.
     - **Two-diner sequential cooking delay (Medium):** 12 dishes instruct cooking *"one portion at a time"* in one skillet to isolate unequal oil/carb portions, causing Plate A to sit cooling for **5–26 minutes** for 2 diners (and much longer for families of 3–5).
     - **Seasoning policy (Low):** All 37 savory dishes omit salt and black pepper (while `recipes.py` states *"Water is the only extra ingredient"* and canned/cooked legumes and tuna are `without salt`).

---

## Part 1 — Mediterranean Cuisine Alignment Review

### Scoring Rubric (100 Points / 5-Point Rating)

Each recipe is scored deterministically in [`kitchen_simulator.py`](kitchen_simulator.py) across five weighted culinary and dietary dimensions:

| Dimension | Max | Criteria |
|---|---:|---|
| **Culinary Heritage & Dish Identity** | 30 | Recognizable Mediterranean dish/template (Greek, Italian/Sicilian, Spanish, Levantine, North African/Maghrebi, Provençal) vs. Mediterranean-inspired fusion vs. generic Western/American diet food. |
| **Core Fat & Seasoning Profile** | 25 | Extra-virgin olive oil (primary fat), tahini, olives, tree nuts, paired with Mediterranean aromatics (lemon, garlic, oregano, basil, parsley, cumin, paprika, cinnamon). |
| **Starch, Grain & Legume Alignment** | 20 | Legumes (chickpeas, lentils, white beans), bulgur, whole-wheat pasta, pita, bread, potatoes vs. non-Mediterranean quinoa (Andean), brown rice, or rolled oats. |
| **Protein & Dairy Alignment** | 15 | Seafood, legumes, poultry, eggs, Greek yogurt, feta, ricotta, Parmesan vs. American 2% cottage cheese or red meat (`steak` — 4 of 21 dinners). |
| **Produce & Dietary Pattern Fit** | 10 | Mediterranean produce (tomato, cucumber, sweet pepper, eggplant, zucchini, spinach, onion, citrus, dates, pear) vs. New World/non-regional reliance (avocado, banana, chia, broccoli). |

**Rating bands:** `5/5` Authentic Mediterranean (`85–100`) · `4/5` Strong Mediterranean (`70–84`) · `3/5` Mediterranean-Adjacent (`55–69`) · `2/5` Weak / Generic Fitness (`40–54`) · `1/5` Off-Cuisine (`<40`).

### Distribution Summary

| Rating | Count | Share | Recipes |
|---|---:|---:|---|
| **5 / 5 — Authentic Mediterranean** | 20 | 41.7% | `shawarma` (98), `tuna_pasta` (98), `bean_dip` (97), `salmon_potato` (97), `shrimp_pasta` (97), `shakshuka` (96), `shrimp_saganaki` (96), `pea_dip` (95), `chicken_tray` (95), `basil_toast` (94), `tuna_toast` (94), `tortilla` (94), `bean_skillet` (94), `chicken_pasta` (91), `lentil` (90), `salmon_citrus` (90), `eggplant_pasta` (89), `steak_tahini` (89), `steak_tagliata` (88), `frittata` (86) |
| **4 / 5 — Strong Mediterranean** | 9 | 18.8% | `pita` (83), `tuna_pita` (83), `stuffed_pepper` (83), `mezze` (79), `chicken_caponata` (78), `greek` (76), `shrimp` (75), `date_boats` (71), `steak` (70) |
| **3 / 5 — Mediterranean-Adjacent** | 11 | 22.9% | `herb` (69), `olive_cottage` (68), `brunch` (67), `ricotta_berries` (66), `egg_toast` (64), `strawberry_toast` (63), `lemon` (61), `salmon` (60), `raspberry` (58), `pepper` (58), `mushroom_oats` (57) |
| **2 / 5 — Weak / Generic Fitness** | 7 | 14.6% | `orange_crunch` (54), `tahini_oats` (53), `orange_chia` (52), `pear_oats` (51), `pear_cottage` (45), `berry` (41), `oat_snack` (40) |
| **1 / 5 — Off-Cuisine** | 1 | 2.1% | `banana` (38) |

### Full 48-Recipe Mediterranean Alignment Matrix

#### Tier A — Everyday First Meals (11 recipes · avg `74.8 / 100`)

| ID | Recipe Name | Rating | Score | Culinary Heritage Assessment | Key Strengths & Non-Mediterranean Deductions |
|---|---|---:|---:|---|---|
| `shakshuka` | Chickpea shakshuka | **5/5** | 96 | North African / Levantine classic | Authentic spiced tomato-pepper-chickpea-egg skillet with pita. Minor: no garlic or salt/pepper. |
| `basil_toast` | Tomato and basil crostini | **5/5** | 94 | Italian crostini + garlic lentils | Classic ricotta-tomato-basil toast paired with olive oil, garlic, spinach, and lentils. |
| `tuna_toast` | Tuscan tuna toast | **5/5** | 94 | Italian / Tuscan (*tonno e fagioli*) | Hallmark white bean, tuna, lemon, olive oil, tomato, and parsley pairing on toast. |
| `lentil` | Lentil + feta salad | **5/5** | 90 | Greek / Eastern Mediterranean salad | Iconic lentil, cucumber, tomato, feta, lemon, and olive oil salad with pita. |
| `frittata` | Zucchini and feta frittata | **5/5** | 86 | Italian frittata + lentil salad | Classic zucchini-onion frittata with feta, pita, and tomato-lentil salad. |
| `pita` | Egg + chickpea pita | **4/5** | 83 | Eastern Mediterranean stuffed pita | Great regional ingredients; loses a few points for zero herbs/spices beyond olive oil and feta. |
| `mezze` | Lemon tahini mezze | **4/5** | 79 | Levantine mezze (w/ cottage cheese) | Authentic hummus + veg + pita, undercut by **180 g American 2% cottage cheese** (labneh/Greek yogurt fits better). |
| `mushroom_oats` | Savory mushroom oats | **3/5** | 57 | American savory oatmeal w/ Italian notes | Olive oil, garlic, spinach, and Parmesan help, but savory boiled oatmeal is modern American wellness food. |
| `orange_chia` | Orange pistachio muesli | **2/5** | 52 | Swiss/American muesli w/ Maghrebi fruit | Greek yogurt, orange, dates, and pistachios are great; cold soaked rolled oats + chia seeds are non-Mediterranean. |
| `pear_oats` | Pear and ricotta oats | **2/5** | 51 | Italian-accented oatmeal fusion | Ricotta, pear, cinnamon, walnuts echo Italian flavors, but hot oatmeal porridge is not Mediterranean. |
| `berry` | Blueberry oat bowl | **2/5** | 41 | North American / Nordic oatmeal bowl | Healthy Greek yogurt & walnuts, but oatmeal + chia + blueberries has no Mediterranean culinary identity. |

#### Tier B — Hearty First Meals (4 recipes · avg `76.8 / 100`)

| ID | Recipe Name | Rating | Score | Culinary Heritage Assessment | Key Strengths & Non-Mediterranean Deductions |
|---|---|---:|---:|---|---|
| `tortilla` | Spanish potato tortilla | **5/5** | 94 | Spanish classic (*tortilla de patatas*) | Authentic Spanish potato-onion tortilla with paprika white beans, garlic spinach, olive oil, and toast (potatoes are boiled rather than olive-oil poached). |
| `tuna_pita` | Tuna and avocado pita platter | **4/5** | 83 | Mediterranean-California fusion | Strong Levantine chickpea-parsley-tahini salad & pita; avocado-mashed tuna shifts filling toward California cafe style. |
| `brunch` | Weekend egg plate | **3/5** | 67 | Western / California brunch plate | Has pita, olive oil, and Greek yogurt, but avocado + blueberries + scrambled eggs reads as Western cafe brunch. |
| `strawberry_toast` | Strawberry ricotta French toast | **3/5** | 63 | Franco-American brunch | Ricotta and pistachios lend an Italian nod, but banana-strawberry French toast is not Mediterranean cuisine. |

#### Tier C — Snacks (12 recipes · avg `62.4 / 100`)

| ID | Recipe Name | Rating | Score | Culinary Heritage Assessment | Key Strengths & Non-Mediterranean Deductions |
|---|---|---:|---:|---|---|
| `bean_dip` | Basil white bean dip | **5/5** | 97 | Italian / Provençal white bean dip | White beans, garlic, lemon, olive oil, basil, Parmesan, and sweet pepper strips — exemplary Mediterranean snack. |
| `pea_dip` | Lemon hummus and pita | **5/5** | 95 | Levantine classic (*hummus bi tahini*) | Textbook chickpeas, tahini, lemon, cumin, cucumber, and pita. |
| `date_boats` | Walnut and date boats | **4/5** | 71 | North African / Sicilian stuffed dates | Medjool dates, ricotta, walnuts, and orange are classic pairings (though 120 g ricotta dwarfs ~2 dates). |
| `olive_cottage` | Savory cottage cheese bowl | **3/5** | 68 | Greek-flavored American cottage cheese | Olives, oregano, tomato, cucumber are authentic, but 2% cottage cheese (with no olive oil) is American diet food. |
| `ricotta_berries` | Strawberry ricotta cup | **3/5** | 66 | Sicilian-style ricotta dessert cup | Whipped ricotta, cinnamon, strawberries, and pistachios feel genuinely Italian; thin on broader Mediterranean pantry markers. |
| `egg_toast` | Avocado egg toast | **3/5** | 64 | Western cafe avocado toast | Whole-wheat toast, lemon, parsley, paprika fit diet guidelines, but avocado-egg toast is modern cafe fare with no olive oil. |
| `raspberry` | Raspberry yogurt | **3/5** | 58 | Generic healthy yogurt bowl | Greek yogurt + walnuts aligns nutritionally, but is generic rather than distinctly Mediterranean. |
| `orange_crunch` | Orange and almond yogurt | **2/5** | 54 | Yogurt-oat hybrid parfait | Orange, dates, almonds, and Greek yogurt are good; boiled oatmeal layered into yogurt pulls it toward fitness parfait. |
| `tahini_oats` | Banana tahini breakfast bites | **2/5** | 53 | Wellness energy bites w/ tahini | Tahini + cinnamon nod to the Levant, but raw oat + mashed banana + chia bites are modern American fitness snacks. |
| `pear_cottage` | Cinnamon pear cottage cheese | **2/5** | 45 | American diet snack | 2% cottage cheese + sliced pear is a classic American low-fat diet plate. |
| `oat_snack` | Banana oat parfait | **2/5** | 40 | American fitness parfait | Cooked oatmeal + banana + chia + yogurt parfait has no Mediterranean culinary heritage. |
| `banana` | Banana + cottage cheese | **1/5** | 38 | American gym / diet snack | 2% cottage cheese + sliced banana + almonds has zero Mediterranean culinary identity (even if macro-friendly). |

#### Tier D — Dinners (21 recipes · avg `83.4 / 100`)

| ID | Recipe Name | Rating | Score | Culinary Heritage Assessment | Key Strengths & Non-Mediterranean Deductions |
|---|---|---:|---:|---|---|
| `shawarma` | Shawarma chicken tabbouleh | **5/5** | 98 | Levantine classic | Bulgur, parsley (20 g), tomato, cucumber, lemon, tahini, cumin, paprika, olive oil, chicken — standout dish. |
| `tuna_pasta` | Sicilian tuna pasta | **5/5** | 98 | Sicilian classic (*pasta col tonno*) | Authentic tuna, tomato, olives, garlic, olive oil, parsley, lemon, and whole-wheat pasta. |
| `salmon_potato` | Salmon with lemon potato salad | **5/5** | 97 | Mediterranean warm potato-bean salad | Salmon, potatoes, white beans, olives, cucumber, parsley, lemon, and olive oil hit every hallmark. |
| `shrimp_pasta` | Lemon shrimp pasta | **5/5** | 97 | Coastal Italian seafood pasta | Shrimp, zucchini ribbons, garlic, olive oil, lemon, parsley, toasted almonds, whole-wheat pasta. |
| `shrimp_saganaki` | Shrimp saganaki | **5/5** | 96 | Greek classic (*garides saganaki*) | Tomato-onion-garlic-oregano-olive oil sauce with shrimp and feta over bulgur. |
| `chicken_tray` | Paprika chicken and potatoes | **5/5** | 95 | Spanish / Mediterranean sheet-pan roast | Roasted paprika potato wedges, pepper, onion, garlic, olive oil, lemon, and parsley with chicken. |
| `bean_skillet` | White bean and egg skillet | **5/5** | 94 | Spanish / North African braised beans | White beans simmered in olive oil, cumin, garlic, tomato, and spinach with poached eggs and toast. |
| `chicken_pasta` | Chicken and basil pasta | **5/5** | 91 | Italian tomato-zucchini-basil pasta | Whole-wheat pasta, olive oil, garlic, tomato, fresh basil, zucchini, Parmesan (+ sliced chicken). |
| `salmon_citrus` | Orange and pistachio salmon | **5/5** | 90 | Sicilian / Eastern Mediterranean bowl | Salmon, orange segments, pistachios, lemon, olive oil, spinach, and bulgur. |
| `eggplant_pasta` | Eggplant and ricotta pasta bake | **5/5** | 89 | Sicilian (*pasta alla Norma*-style bake) | Roasted eggplant, tomato, basil, spinach, ricotta, Parmesan, whole-wheat pasta, olive oil. (Needs garlic.) |
| `steak_tahini` | Sirloin with tahini and mushrooms | **5/5** | 89 | Levantine-inspired tahini bulgur bowl | Bulgur, lemon-tahini sauce, parsley, olive oil, onion, mushrooms (+ lean sirloin). |
| `steak_tagliata` | Sirloin tagliata | **5/5** | 88 | Tuscan classic (*tagliata di manzo*) | Sliced sirloin over tomato/spinach (spinach subs for arugula) with shaved Parmesan, lemon, olive oil, oregano potatoes. |
| `stuffed_pepper` | Lentil and feta stuffed peppers | **4/5** | 83 | Greek *gemista*-style stuffed peppers | Lentils, tomato, garlic, oregano, olive oil, broiled feta in red peppers; slight deduction for Andean quinoa. |
| `chicken_caponata` | Chicken with eggplant caponata | **4/5** | 78 | Adapted Sicilian caponata (w/ quinoa) | Eggplant, tomato, olives, onion, basil, lemon; misses caponata's *agrodolce* (vinegar/capers) and uses quinoa. |
| `greek` | Greek chicken | **4/5** | 76 | Greek chicken bowl (w/ quinoa) | Classic oregano-lemon-oil-feta-tomato-cucumber flavors, undercut by Andean quinoa instead of bulgur/orzo/pilaf. |
| `shrimp` | Garlic shrimp | **4/5** | 75 | Mediterranean garlic-lemon shrimp bowl | Shrimp, garlic, olive oil, lemon, red pepper, spinach are great; brown rice feels generic. |
| `steak` | Sirloin + chickpeas | **4/5** | 70 | Mediterranean chickpea-feta bowl | Chickpeas, pepper, oregano, feta, olive oil work well; brown rice + red meat + no lemon/acid cap the score. |
| `herb` | Oregano chicken | **3/5** | 69 | Greek-inspired bowl (w/ brown rice) | Tomato, oregano, olive oil, feta, spinach, chicken — brown rice and no lemon pull it toward generic bowl. |
| `lemon` | Lemon chicken | **3/5** | 61 | Bodybuilder macro bowl w/ lemon dressing | Chicken + brown rice + steamed broccoli is classic American fitness food dressed with lemon/garlic/oil. |
| `salmon` | Salmon + greens | **3/5** | 60 | Western health macro bowl | Salmon + brown rice + steamed broccoli/spinach with lemon and oil; nutritionally sound, culinarily generic. |
| `pepper` | Pepper sirloin | **3/5** | 58 | Generic macro bowl (sirloin & quinoa) | Lean sirloin + Andean quinoa + peppers/spinach/garlic with no herbs or acid lacks Mediterranean character. |

### Key Catalog-Level Cuisine Observations
- **Catalog strengths:** Extra-virgin olive oil is the sole cooking fat (`0` butter/cream/refined sugar), legumes (`chickpeas`, `lentils`, `beans`) appear in 16 recipes, seafood (`salmon`, `shrimp`, `tuna`) appears in 9 recipes, and whole grains/produce dominate.
- **Catalog blind spots for "Mediterranean kitchen" branding:**
  - **Cottage cheese (`cottage`)** is the #1 culinary outlier (4 recipes); swapping to strained Greek yogurt, labneh, or ricotta would immediately raise Mediterranean authenticity.
  - **Quinoa (5 dinners)** and **brown rice (6 dinners)** are the main dinner authenticity drag; replacing some with **bulgur, farro, barley, orzo, or potatoes** would bring the Tier D average above 90/100.
  - **Missing authentic Mediterranean flavor staples:** Red wine / balsamic vinegar (critical for `chicken_caponata`), capers, arugula (for `steak_tagliata`), mint/dill/rosemary/thyme, lemon zest, and an explicit salt & black pepper policy.
- **Note on the 8 trial expansion recipes in [`docs/recipe-expansion/recipes/`](../recipe-expansion/recipes/):** Those files are explicitly non-Mediterranean or experimental household imports (Mexican-, Japanese-, Indian-, and Moroccan-inspired dishes plus two adjustable-portion snack variants) and were excluded from the 48-recipe Mediterranean score. Notably, their JSON format already models much better kitchen instructions (`tools` explicitly lists scale, measuring spoons, knife, cutting board, and thermometer; steps explicitly include 165°F reheating).

---

## Part 2 — Python Kitchen Simulator Architecture & Methodology

[`docs/review/kitchen_simulator.py`](kitchen_simulator.py) reads `catalog.json` and `recipes.json` directly and executes a deterministic step-by-step kitchen simulation for each of the 48 recipes:

- **Fridge & Pantry Inventory State Machine:** Stocks all 54 ingredients into `fridge`, `pantry`, or `fridge_prep` (`40°F` for `state == "cooked"` meal-prep items and chilled produce/dairy; `68°F` for pantry staples/alliums/potatoes; unlimited tap `water`; **no salt or black pepper** per `recipes.py`). Verifies 100% ingredient coverage across `uses` and step prose, checks edible-portion weighing notes (pitted dates/olives, peeled oranges), and tracks split-use consumption (catching depleted dressings or un-toasted bread).
- **Appliance & Equipment Simulation:**
  - **Oven:** Validates preheat temperature (`°F`/`°C`), mode (`roast`/`bake`/`broil`), broil rack distance, parchment heat-rating, oven-safe vessels, approximate duration, and doneness cues.
  - **Stovetop (4 burners):** Validates vessel (`skillet`/`saucepan`/`lidded`), liquid presence for boiling/steaming, burner heat level (`low`, `medium-low`, `medium`, `high`, `simmer`), cook duration, dry-toasting technique, and low-oil scorching ratios (`tsp oil / 100 g raw veg` at minimum `oil` and maximum veg levers).
  - **Toaster & Pita Warming:** Verifies `bread` enters the toaster before being called `"toast"`, and verifies a heating appliance exists whenever warm pita is requested.
  - **Refrigerator:** Checks whether chilling/soaking steps disclose a minimum duration.
  - **Food Thermometer & Safety:** Cross-checks mixed egg dishes (`160°F / 71°C`), baked casseroles (`165°F / 74°C`), hard-boiled egg timers, raw-protein cooking prerequisites (`165°F` poultry / `145°F` fish, shrimp, beef), chilled-to-warm reheating tools, and Web vs. PDF salmon thawing parity.
- **Multi-Diner Unequal-Portion & Timeline Simulation:** Models both a solo base cook (`1 diner`) and an unequal two-diner household (`Adult A` at minimum levers + `Adult B` at maximum levers), computing total active time and **Plate A cooling wait time** for sequential *"one portion at a time"* recipes, plus `smallerPortion` (20 g oats) and half-size family serving (`0.5 g` spice) edge cases.

Re-run at any time after recipe revisions:
```powershell
python docs/review/kitchen_simulator.py
```

---

## Part 3 — Kitchen Simulation Findings

### Aggregate Issue Counts (48 Built-In Recipes)

| Severity | Count | Summary |
|---|---:|---|
| **Blocker** | **0** | Zero missing recipes, zero unused catalog ingredients, zero missing oven temperatures. |
| **High** | **29** | 12 recipe-specific step/appliance/timing bugs across 11 recipes + 17 recipes missing raw-to-cooked protein preparation/internal-temp methods. |
| **Medium** | **76** | 30 missing grain/legume prep methods, 15 missing stovetop heat levels, 12 sequential-cooking cooling delays, 4 missing oven time estimates, 3 dry-toast heat omissions, 3 Tier D bowls with no reheat tool, 2 mixed-egg thermometer omissions, 2 low-oil scorching risks, 1 shared-sauce split omission, 1 crushed-spice dry-toast scorching risk, 3 recipe-specific minor tool omissions. |
| **Low** | **148** | 37 savory salt/pepper policy omissions, 30 implicit knife omissions, 22 missing cook times, 16 sub-gram spice measurability flags, 12 implicit warm-precooked reheat steps, 10 missing colander/strainer listings, 7 unspecified pita-warming methods, 5 orange peel-weighing ambiguities, 3 Web-omitted salmon thawing warnings, 2 broccoli peeler omissions, 1 whisk omission, 1 raw garlic box-grater hazard, 1 tiny 20 g oats boil-dry risk. |

---

### A. Concrete Recipe-Specific Execution Defects (Must Fix Before Kitchen Rollout)

| # | Severity | Recipe(s) | Step | Defect Code & What Fails in the Simulated Kitchen | Recommended Author Fix |
|---:|---|---|---|---|---|
| 1 | **High** | `salmon_potato` | Step 4 | **`DEPLETED_DRESSING_REFERENCED`:** Step 2 whisks each diner's lemon, oil, and parsley and folds **100% of it** into the warm potatoes and white beans. Step 4 then instructs *"Lay each weighed portion over its salad and spoon its dressing over the fish."* No dressing remains in the bowl. | In Step 2, explicitly reserve a portion (e.g., *"Fold half (or most) of each dressing into the matching warm potatoes..."*), then spoon the reserved dressing over the salmon in Step 4. |
| 2 | **High** | `olive_cottage` | Step 2 | **`UNTOASTED_BREAD_CALLED_TOAST`:** `tools` lists `"Toaster, knife and bowl"` and `bread: 1`, and Step 2 says *"distribute it across the bowl and toast"*, yet **no step ever tells the cook to toast the bread.** | Add *"Toast the bread until crisp"* to Step 1 or Step 2 before distributing the oregano. |
| 3 | **High** | `lemon`, `salmon` | Step 1 | **`MISSING_STEAM_WATER`:** Both instruct to *"Steam"* broccoli (and spinach in `salmon`) in a `"Lidded skillet"`, **without ever telling the cook to add water** (unlike `stuffed_pepper` Step 1, which says *"with a little water"*). A dry lidded skillet chars broccoli instead of steaming it. | Add water quantity, heat level, and time: e.g., *"Add a thin layer (about ¼ cup) of water to a lidded skillet, bring to a simmer over medium heat, cover and steam 4–6 minutes until bright green and just fork-tender."* |
| 4 | **High** | `lentil`, `egg_toast` | Step 1 | **`BLIND_HARD_BOIL_NO_TIME`:** *"Cover the eggs with water in a saucepan. Bring to a boil, then simmer until both whites and yolks are firm."* Unlike fried or poached eggs, **a cook cannot see yolk firmness inside a shell** without a simmer time. | Specify an explicit duration (e.g., *"simmer gently for 9–11 minutes until both whites and yolks are firm"*). |
| 5 | **High** | `orange_chia`, `tahini_oats` | Step 1 / Step 2 | **`MISSING_CHILL_DURATION`:** `orange_chia` (*"Cover and refrigerate until the oats soften"*) and `tahini_oats` (*"Cover and chill in the refrigerator until thick"*) give **no chilling time**. A user starting `orange_chia` at breakfast discovers too late that rolled oats need hours/overnight to soften. | State explicit minimum chill windows (e.g., *"at least 4 hours or overnight"* for `orange_chia`; *"20–30 minutes"* for `tahini_oats`) and flag `orange_chia` as make-ahead. |
| 6 | **High** | `mezze`, `lentil`, `tuna_pita`, `pea_dip` | Step 3 / Step 4 | **`NO_APPLIANCE_TO_WARM_PITA`:** All four instruct the cook to warm or serve *"warm pita"*, yet their `tools` lists contain **no heating appliance** (`mezze`: *"Blender or sturdy fork"*; `tuna_pita`: *"Two bowls and fork"*; `pea_dip`: *"Bowl, mug and sturdy fork"*; `lentil`: *"Saucepan, mixing bowl, whisk and fork"* — a wet boiled-egg saucepan cannot warm pita). Plus all 7 warm-pita recipes (`+ pita`, `shakshuka`, `frittata`) omit *how* to warm the pita. | Add a dry skillet or toaster to `tools` for `mezze`, `lentil`, `tuna_pita`, and `pea_dip`, and give a brief warming cue (e.g., *"warm in a dry skillet over medium heat for 30–60 seconds per side, or briefly in a toaster"*). |
| 7 | **Medium** | `pita`, `brunch` | Step 2 / Step 3 | **`MIXED_EGG_NO_THERMOMETER_IN_STEP`:** Both beat eggs and cook them with spinach in a skillet (mixed egg dishes), yet omit `160°F (71°C)` and `food thermometer` from steps and `tools`. Meanwhile `RecipeMethod.tsx` explicitly prints: *"Check mixed egg dishes with a food thermometer for 160°F (71°C)."* | Either add `"food thermometer"` and `160°F (71°C)` to `pita` and `brunch` (matching `frittata`, `tortilla`, `strawberry_toast`), or clarify in `RecipeMethod.tsx` that scrambled eggs are judged firm with no liquid egg remaining. |
| 8 | **Medium** | `stuffed_pepper` | Step 3 | **`SHARED_SAUCE_SPLIT_UNSPECIFIED`:** Step 2 cooks a shared tomato-garlic-oil base in one skillet, then Step 3 folds each diner's unequal lentils and quinoa into *"their tomato mixture"* without instructing to divide the tomato base equally or listing mixing bowls in `tools` (`"Lidded skillet and broiler-safe dishes"`). | Add *"bowls"* to `tools` and instruct *"Divide the tomato mixture evenly among separate bowls (one per diner), then fold in each diner’s cooked lentils and quinoa."* |
| 9 | **Medium** | `shawarma` | Step 3 | **`CRUSHED_SPICE_DRY_TOAST`:** *"Crush cumin with a mug and toast briefly in a dry skillet"* (with no heat level or time). Pre-crushed cumin seeds scorch in seconds in a dry skillet. | Reverse the order and specify heat/time: *"Toast whole cumin seeds in a dry skillet over medium-low heat for 30–60 seconds until fragrant, remove from heat, then crush with the bottom of a mug."* |
| 10 | **Medium** | `chicken_tray`, `steak_tagliata` | Recipe | **`LOW_OIL_SCORCHING_RISK`:** At minimum `oil = 1 tsp` (`4.5 g`) and maximum `potato = 400 g`, `chicken_tray` splits `1 tsp` between 400 g potato wedges (~¾ tsp) and 185 g pepper+onion (~¼ tsp), while `steak_tagliata` uses **½ tsp oil** on 400 g raw potatoes (`0.12 tsp / 100 g`). Even on parchment, wedges will dry out and stick without moisture or oil guidance. | Note tossing wedges with a tablespoon of water plus the oil (or misting with water) when using minimum oil, and flipping carefully to prevent sticking. |
| 11 | **Low** | `salmon`, `salmon_citrus`, `salmon_potato` | Recipe | **`SALMON_THAW_NOTE_OMITTED_IN_WEB`:** [`docs/library/recipes.py`](../library/recipes.py#L153) prints the FDA §3-501.13 E vacuum-pack safety note (*"Remove vacuum wrap before refrigerator thawing"*), but [`RecipeMethod.tsx`](../../web/src/features/library/RecipeMethod.tsx) omits it completely on Web and Android. | Add a `salmon` check in `RecipeMethod.tsx` matching `recipes.py` so phone/web users see the same FDA vacuum-pack thawing warning. |
| 12 | **Low** | `bean_dip`, `oat_snack`, `strawberry_toast` | Step 1 / Step 2 | **Focused technique/tool polish:** `bean_dip` instructs grating 3 g (1 clove) of raw garlic on a generic `"grater"` (fingertip hazard — specify fine microplane or finely mince); `oat_snack` drops dry oats to `20 g` (~2.5 tbsp) under `smallerPortion` (boils dry rapidly on a stove — note microwave option or watch closely); `strawberry_toast` whisks twice without listing a `"whisk"` in `tools`. | Adjust wording/tool lists as noted. |

---

### B. Systemic Cookbook Gaps Affecting Multiple Recipes

#### 1. Missing Raw-to-Cooked Protein & Dry-to-Cooked Grain Prerequisites (17 Protein Dinners · 30 Grain/Legume Recipes)
- **Simulation observation:** Meal Tally's grocery list applies cooked-yield divisors (`chicken ÷ 0.80`, `salmon ÷ 0.82`, `steak ÷ 0.80`, `shrimp ÷ 0.78`), so the household's refrigerator starts with **raw** meat/seafood — yet **all 17 meat/seafood dinners** assume already-cooked (and in 12 cases *"warm cooked"*) protein with **zero cooking methods, temperatures, or safe minimum internal temperatures** (`165°F / 74°C` for chicken; `145°F / 63°C` for salmon, shrimp, and whole-cut sirloin) anywhere in `recipes.json` or `RecipeMethod.tsx`.
- Similarly, **30 recipes** assume pre-cooked `rice`, `quinoa`, `bulgur`, `pasta`, `lentils`, `chickpeas`, or `beans` with no dry-to-cooked water ratios, simmering times, or canned-vs-dry note.
- Furthermore, **3 Tier D dinners** (`greek`, `salmon_citrus`, `herb`) list **no heating vessel at all** in `tools` (`"Mixing bowls, fork and whisk"`, etc.), never clarifying whether cooked chicken/salmon and grains should be served chilled or reheated (and `chicken_tray` Step 4 asks for *"warm cooked chicken"* while listing only `"Sheet pan, baking parchment and bowls"`).
- **Author recommendation:** Add a concise **"Meal-Prep Basics / Component Prep"** card (in both `RecipeMethod.tsx` / app help and `recipes.py` front matter) covering raw-to-cooked methods & safe internal temperatures for the 4 proteins (`chicken` 165°F, `salmon`/`shrimp`/`steak` 145°F) and boiling/rinsing basics for the 7 grains/legumes, AND explicitly mark whether `greek`, `salmon_citrus`, `herb`, `shawarma`, and `salmon_potato` are served chilled or warm (and add a reheating note/vessel where warm).

#### 2. Missing Stovetop Heat Levels & Thermal Time Estimates (15 Stovetop Heat · 3 Dry-Toast · 4 Oven Times · 22 Cook Times)
- **Oven temperatures:** All 3 bake/roast recipes now specify exact °F/°C (`chicken_tray` 425°F, `steak_tagliata` 425°F, `eggplant_pasta` 425°F → 375°F) and `stuffed_pepper` specifies broiling rack position (~6 in). **However, 0 of 4 oven dishes give an estimated roast/bake/broil duration**, leaving cooks unable to time dinner or know when to check the oven (e.g., ~20–25 min for potato wedges, ~15–20 min for eggplant, ~15–20 min for pasta bake, ~2–4 min for broiling feta).
- **Stovetop heat levels:** **15 recipes** (`shakshuka`, `pita`, `mushroom_oats`, `frittata`, `brunch`, `chicken_pasta`, `chicken_caponata`, `shrimp`, `shrimp_pasta`, `pepper`, `salmon`, `shrimp_saganaki`, `steak`, `steak_tahini`, `bean_skillet`) omit burner heat levels on sautéing, browning, wilting, simmering, or egg-cooking steps, and **3 dry-toasting steps** (`brunch`, `shrimp_pasta`, `shawarma`) omit heat levels.
- **Cook times:** **22 of 48 recipes** omit all time estimates on thermal steps. While visual/thermometer doneness cues are rightly prioritized for safety, adding approximate ranges (e.g., *"over medium heat, 4–5 minutes, until..."*) prevents scorching and makes real-world meal timing workable.

#### 3. Sequential "One Portion at a Time" Cooling Delay in Multi-Diner Households (12 Recipes)
To prevent pooling unequal `oil` (`1–4 tsp`) or carb levers, 12 hot skillet dishes instruct cooking one diner's serving at a time:

| Recipe | 1-Diner Est. | 2-Diner Est. | Est. Plate A Wait (2 Diners) | Est. Plate A Wait (4 Diners) |
|---|---:|---:|---:|---:|
| `shakshuka` | 26 min | 52 min | **~26 min** | ~78 min |
| `bean_skillet` | 21 min | 41 min | **~19 min** | ~57 min |
| `shrimp_saganaki` | 19 min | 37 min | **~17 min** | ~51 min |
| `chicken_pasta` | 18 min | 34 min | **~14 min** | ~42 min |
| `chicken_caponata` | 18 min | 34 min | **~14 min** | ~42 min |
| `tortilla` | 29 min | 51 min | **~12 min** | ~36 min |
| `pepper`, `shrimp`, `steak`, `steak_tahini` | 11 min | 20 min | **~7 min** | ~21 min |
| `basil_toast`, `shrimp_pasta` | 9–10 min | 16 min | **~5 min** | ~15 min |

- **Author recommendation:** For dishes where only `oil` (and optionally a grain/protein plated afterward) varies per diner — such as `pepper`, `shrimp`, `steak`, `chicken_pasta`, `chicken_caponata`, `shrimp_saganaki`, `shrimp_pasta`, and `steak_tahini` — consider sautéing the shared vegetables in **1 tsp oil per diner** (the shared minimum) in one wide skillet, dividing equally onto plates, and drizzling each diner's **remaining oil (`0–3 tsp`)** directly onto their plate. That preserves exact ±0 kcal per-plate accuracy while eliminating sequential cooling delays! For dishes where eggs poach directly over unequal legumes (`shakshuka`, `bean_skillet`, `tortilla`), explicitly advise running two skillets in parallel on two burners for 2+ diners (and list *"one small skillet per diner"* in `tools`).

#### 4. Seasoning Policy, Scale Resolution & Consistent Tool/Weighing Conventions
- **Zero salt & black pepper (37 savory dishes):** Because [`recipes.py`](../library/recipes.py#L81) explicitly states *"Water is the only extra ingredient"* and catalog legumes/tuna are `without salt`, strictly following the recipes produces unseasoned boiled potatoes, steamed broccoli, tomato sauces, and eggs. Add an explicit policy line (e.g., *"Salt and black pepper are optional to taste (zero calories, not tracked in macros)"* or an explicit sodium-free rationale).
- **Sub-gram spice measurability (16 recipes):** `1 g` of `oregano`, `cinnamon`, `paprika`, or `cumin` becomes **`0.5 g`** on a half-size family serving — below the `1 g` resolution of standard kitchen scales. Provide approximate volumetric equivalents (e.g., `1 g ≈ ½ tsp dried oregano / ⅜ tsp cinnamon / ½ tsp paprika`).
- **Orange edible-weight note (5 recipes):** `orange_chia`, `mushroom_oats`, `orange_crunch`, `date_boats`, and `salmon_citrus` weigh raw orange in grams (USDA FDC `169097` edible flesh) without saying *"peel before weighing"* (unlike dates and olives).
- **Standardized `tools` baseline:** `30` recipes omit `knife` (and cutting board), `10` omit `colander/strainer`, `2` omit `peeler` for broccoli stems (`lemon`, `salmon`), and `0` list `kitchen scale` or `measuring spoons` (even though the newer trial recipes in `docs/recipe-expansion/recipes/` list them explicitly). Either standardize `tools` across all 48 recipes or add a single header note (*"Basic kit assumed: kitchen scale, measuring spoons, chef’s knife, cutting board, and strainer"*), then ensure every specialty/heating tool (`toaster`, `dry skillet`, `whisk`, `peeler`, `food thermometer`, `bowls`) is never omitted.

---

## Part 4 — Prioritized Action Plan for the Author

1. **Immediate Text & Safety Fixes (High priority · zero catalog/solver/hash churn in `recipes.json` + `RecipeMethod.tsx`):**
   - Fix `salmon_potato` Step 2/4 (reserve dressing for the fish), `olive_cottage` Step 1–2 (add bread toasting step), `lemon` & `salmon` Step 1 (add steaming water, heat, and time), `lentil` & `egg_toast` Step 1 (add 9–11 min egg simmer time), `orange_chia` & `tahini_oats` (add chill times & make-ahead flag), and `mezze`/`lentil`/`tuna_pita`/`pea_dip` (add pita-warming tool & method).
   - Add the FDA §3-501.13 E vacuum-pack salmon thawing warning to `RecipeMethod.tsx`.
   - Reconcile `pita` & `brunch` mixed-egg thermometer guidance with `RecipeMethod.tsx`.
   - Fix `stuffed_pepper` Step 3 (divide shared tomato base into bowls before folding unequal grains) and `shawarma` Step 3 (toast whole cumin seeds before crushing).
2. **Cookability & Timing Upgrade (Medium priority · text-only in `recipes.json` + front matter):**
   - Add stovetop heat levels (15 recipes + 3 dry-toast steps) and approximate duration ranges for all 4 oven recipes and 22 stovetop recipes.
   - Add a **Component Prep & Safe Temperatures** reference block (raw-to-cooked poultry `165°F`, seafood/beef `145°F`, dry-to-cooked grains/legumes, and chilled-vs-warm guidance for `greek`/`salmon_citrus`/`herb`/`chicken_tray`).
   - Add the **shared-minimum oil + plate-drizzle** option on the 8–10 shared vegetable-sauté dinners to eliminate 7–17 min sequential cooling delays, and clarify optional salt/black pepper + `0.5–1 g` spice teaspoon equivalents + peel-before-weighing for oranges.
3. **Mediterranean Cuisine Strengthening (Optional Catalog `m1a.3` / Post-Pilot Pass):**
   - Replace American **2% cottage cheese** (`banana`, `pear_cottage`, `olive_cottage`, `mezze`) with Greek yogurt, labneh, or ricotta, or rebrand Tier C snack expectations clearly if cottage cheese is retained for protein targets.
   - Replace **quinoa** and **brown rice** in selected dinners (`greek`, `chicken_caponata`, `stuffed_pepper`, `herb`, `shrimp`) with bulgur, farro, barley, orzo, or potatoes.
   - Consider adding 3–4 small Mediterranean flavor ingredients in a future catalog update (red wine vinegar for true *agrodolce* caponata, capers, arugula for Tuscan *tagliata*, and dried thyme/rosemary or fresh mint/dill).
