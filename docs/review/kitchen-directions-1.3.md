# Kitchen directions 1.3.3

The [recipe book](../../reference/python/recipes.json) keeps all 48 meal IDs, meal versions and ingredient quantities from catalog `m1a.2`. The catalog, purchase yields and nutrition calculations are unchanged. The [printable booklet](../library/recipes.pdf) puts preparation guidance on page 2. The app and [offline library](../library/meal-library.html) show the relevant components with each recipe, including on printouts.

Build 7 follows up on the external review of draft 1.3. The equipment list covers thermometers and reheating pans. Nine dinners now state the conditions for sharing a pan in the numbered steps. The citrus salmon amount appears where the fish is weighed. The basil toast starts with reheating leftover lentils.

In build 8, recipes that reheat leftovers list a covered saucepan for each component to reheat. For example, leave the vegetables in the skillet while reheating the sirloin and quinoa in separate covered saucepans. If burners are limited, reheat the components in turns.

Build 9 distinguishes food heated in the skillet from food reheated separately. The catalog tests follow each cooked ingredient to its numbered step. Of the 49 uses across 30 dishes, 34 have separate reheating instructions, 11 are served without heating and four use the skillet. This covers steps that used to assume the beans or chickpeas were already hot.

## What to check in the kitchen

- In Sirloin + chickpeas, heat the drained chickpeas with the peppers. The two covered saucepans are for the rice and sirloin. For Spanish potato tortilla, use the skillet after the tortilla comes out. In the white bean skillet and chickpea shakshuka, heat each diner's beans or chickpeas in their own sauce before adding eggs. Test both newly opened canned legumes and chilled leftovers. The times are estimates. Verify leftovers reach 165°F (74°C) throughout with a thermometer.

- Raw shopping weights are estimates. Cook the protein first and weigh each serving cooked. Dry grain ratios describe a batch. Weigh the listed amount after cooking. Use no-salt-added canned pulses or follow the dry preparation instructions.
- For a shared sauté using 1 tsp per diner, two people allocated 1 and 4 tsp contribute 1 tsp each to the pan. Split the equal vegetable portions, then drizzle the remaining 3 tsp onto the second plate. If a smaller serving has less than 1 tsp available or the vegetables differ, use separate pans. Keep unequal grains, proteins and dressings separate.
- Test the capped snack with 20 g oats and quarter servings of `orange_crunch` (8.75 g) and `oat_snack` (12.5 g). Try both potato trays with 400 g potato and 1 tsp oil. Check for scorching and sticking. Cooking times are estimates. The methods still need physical trials, including meal timing with several diners and limited burners.
- Salt and black pepper are optional additions for savory recipes. They and water are excluded from planned purchases and nutrient totals. Use the listed oil. For a half-gram of spice, measure by weight or divide a larger measured amount. Spoon volumes vary with grind and packing.

## Simulator results

Run `python docs/review/kitchen_simulator.py` from the project root. The [original review](mediterranean-kitchen-simulation-review.md) records the 1.2 baseline. The simulator is unchanged.

| Draft | Blocker | High | Medium | Low |
| --- | ---: | ---: | ---: | ---: |
| 1.2 | 0 | 29 | 76 | 148 |
| 1.3 | 0 | 17 | 32 | 57 |
| 1.3.1 | 0 | 17 | 32 | 57 |
| 1.3.2 | 0 | 17 | 32 | 57 |
| 1.3.3 | 0 | 17 | 32 | 57 |

The remaining flags need interpretation.

| Count | Trigger | Where to check |
| ---: | --- | --- |
| 17 high, 30 medium | The simulator flags cooked proteins and staples from their ingredient IDs, without reading the preparation guide. | `prep.components` has directions for all 11 cooked ingredients. The reference validator checks coverage. |
| 2 medium, 1 low | The oil and small-oat rules inspect quantity extremes. | The two potato recipes add water and turn the wedges gently. The 20 g oat option calls for a small pan, low heat and frequent stirring. Physical results remain unverified. |
| 37 low | The seasoning rule searches numbered steps only. | `prep.seasoning` appears alongside the steps and in the booklet index. |
| 16 low | The spice rule checks gram quantities only. | `prep.spices` covers subgram portions. |
| 3 low | The salmon rule assumes the app omits the thawing warning. | The salmon and shrimp instructions include the warning. App tests check both dialogs and paper copies. |

The Mediterranean alignment score stays at 75.6/100. Replacing cottage cheese, swapping grains or adding new herbs would require a separate catalog review of amounts, nutrition, allergens and household plans.

## Sources

The [FoodSafety.gov temperature chart](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures) distinguishes whole steak with a three-minute rest from fish and lists a visual check for shrimp. Use [FDA egg guidance](https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety) and [FDA handling guidance](https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling) for cooking, cooling and reheating. [FDA Food Code §3-501.13(E)](https://www.fda.gov/media/194741/download#page=98) covers the vacuum-pack warning for seafood labeled to remain frozen until use. The [Food Code definition](https://www.fda.gov/media/194741/download#page=35) includes crustaceans. The [CDC choking prevention guide](https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html) informs the young child reminder on screen and on scheduled printouts.

The [whole grain cooking guide](https://extension.okstate.edu/county/mcclain/media/docs/educational-lessons/cooking-whole-grains.pdf#page=2) and [University of Maine guidance on dried beans](https://extension.umaine.edu/food-health/2021/09/02/how-to-store-and-cook-dried-beans/) give starting points for water, soaking and timing. Follow the package for the specific variety.
