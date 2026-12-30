# More recipes and easier imports

Planned for [Phase 2](../roadmap.md#phase-2--remaining-product-work), after direct Android distribution and before Google Play. Start testing recipes with households during the Android pilot. The starter files work with the existing app.

## Try it now

Use the [quick start](START-HERE.txt), [six dishes and two snack variations](recipes/) and [copyable AI prompt](meal-tally-prompt.txt). In **Recipes → Browse**, people can enter a dish with **Add recipe**, use **Make a copy** on a starter dish or **Import recipe** from text or a file. These actions can be easy to miss when someone arrives from **Swap a meal**. See the [existing review steps](../../web/README.md#household-recipes-and-ratings).

The library has 48 built-in dishes and 54 ingredients. A household can already write its own recipe, but a single missing ingredient can block approval. For example, the catalog includes lemon juice and lacks lime juice. A family recipe that calls for lime should keep that line intact in a draft until a suitable entry is available.

## Current catalog review

The [review of 48 recipes](../review/receipe_review.md) and the external follow-up led to the following changes in catalog m1a.2 and recipe drafts 1.2. [Drafts 1.3.3](../review/kitchen-directions-1.3.md) add raw-to-cooked preparation, timing and seasoning guidance to the [booklet](../library/recipes.pdf). The cooking directions still need kitchen testing with individual households.

1. **Measure before mixing.** Across the three [reference rotations](../../reference/python/meal_library.py), both adults ate 18 dinners and all 18 assigned different quantities of at least one ingredient. Twelve assigned unequal amounts of oil. An equal split of pooled oil would change each plate by more than 15 kcal on six nights. For lemon chicken, 1½ and 3½ tsp become 2½ tsp each, a difference of 39.78 kcal per plate. The new steps separate dressings and portions. The printout shows each plate before the cooking steps.
2. **Use self-contained directions.** The library, planned meals, saved weeks and printouts share [the same directions and guidance](../../web/src/features/library/RecipeMethod.tsx). The [FoodSafety.gov chart](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures) lists 160°F (71°C) for egg dishes such as frittatas and 165°F (74°C) for casseroles and reheated leftovers. See also [FDA egg guidance](https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety). Check the techniques at both portion extremes, including eggs, oven dishes, ready-to-eat oats and small family servings.
3. **Protect existing households.** The [catalog generator](../../web/scripts/catalog.mjs) hashes the full catalog, including serving descriptions. This release accepts the previous m1a.1 digest and the current digest. It verifies backups before upgrading the identifier and keeps the quantities, revisions and logged intake intact. Unknown catalogs still fail validation. Recheck [upgrade compatibility](../../web/src/data/catalogUpgrade.test.ts) for every future release. Refresh both phones before editing a shared plan, since older builds do not recognize the new catalog.

For shared first meals, weigh dry oats and raw potatoes before cooking each portion separately. Cook shakshuka and the lentils for basil toast one serving at a time. In a family meal, choose **View portion → Compare everyone** to see the measured plates beside the family estimates. Keep each dressing bowl beside the corresponding plate. In kitchen trials, note whether the scale can resolve a small serving such as 0.5 g of oregano.

### Two smaller snacks

The [web planner](../../web/README.md#meal-limits-and-refeed-breakfast) now tries a smaller portion when an enabled snack limit rules out every regular size. No import is needed. Both minimums use 10 g of almonds. The planner still checks the entire day and week.

| Built-in snack | Regular minimum | Smaller minimum | What changes per serving |
| --- | ---: | ---: | --- |
| Banana oat parfait | 578.02 kcal | 464.32 kcal | Use 20 g of dry oats when needed. Keep 50 g as the base. |
| Orange and almond yogurt | 505.75 kcal | 478.05 kcal | Use 20 g of pitted dates when needed. Keep 30 g as the base. |

The optional [parfait](recipes/banana-oat-parfait.json) and [orange yogurt](recipes/orange-almond-yogurt.json) files let a household try both sizes even without a snack limit. They create separate household recipes. Reducing fixed portions across all households made one sample week infeasible in testing. The built-in rule leaves all [39 reference results](../fixtures/README.md) intact.

## Proposed release sequence

| When | What people can do | How to check it |
| --- | --- | --- |
| During the Android pilot | Try the six dishes and two snack variations, import a family dish and name two cuisines to add next. | Check that a cook can prepare two different planned plates. Ask which dishes they would cook again, which ingredients blocked them and whether they found Add recipe without coaching. |
| Phase 2, first release | Find **Add your own** in Recipes, including a route from the swap screen. Choose **Write**, **Copy a dish**, **Paste or upload** or **Use my AI chat**. Filter by cuisine in Browse and Swaps. | Try each path on both phones. Return to the original meal after saving. An incomplete recipe remains a draft. Approval alone never replaces a meal. |
| Same update | Choose from eight additional built-ins across the two most requested cuisines. Add the ingredients needed to make those dishes and the most requested family recipes. | Test one first meal, one snack and two dinners per cuisine. Confirm preparation, portions, swaps, shopping and exclusions with a household. |
| Phase 2, later releases | Grow to six additional cuisines and 24 new dishes in total, bringing the library to 72. Offer optional cuisine preferences for weekly planning. | Measure whether a week actually includes more distinct dishes. Keep diner exclusions and meal limits in force, and explain when a requested cuisine cannot fit. |

The counts are proposals. All eight trial files are household imports for feedback and still need kitchen testing. Include dishes from different regional traditions and offer multiple tags for dishes with mixed influences. Keep an **All cuisines** option and preserve existing untagged household dishes.

## Using an existing AI account

1. Let the cook choose **Create a dish** or **Format my recipe**. Show an editable prompt with the meal slot, servings, requested cuisine, supported ingredients and import format. Include only details the cook chooses. Leave out names, profiles, targets, weight history, ratings and the rest of the plan.
2. **Copy prompt** lets them use their own ChatGPT, Gemini, Claude or other chat session. Provide a plain text fallback. Meal Tally needs no provider login, API key or automated chat request for this flow.
3. On return, paste just the finished recipe. On Android, support [receiving shared text](https://developer.android.com/develop/ui/compose/sharing/receive) where the sending app offers it. If the share contains only a URL, explain how to copy the answer. Never retrieve a private chat or require a public conversation link.
4. Route the text through the [current importer](../../web/src/domain/catalog/import.ts). Preserve original ingredient lines. Highlight uncertain matches, units, yield and preparation state. Let the cook set sensible portion ranges. Compute nutrition from reviewed catalog data. Require a person to review the result before approval.

If users ask for **Save to Meal Tally** directly inside a chat, test a connector that can only submit a new draft to an authorized household. [ChatGPT tools](https://developers.openai.com/plugins/build/mcp-server) and [Claude connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities) support this kind of integration through the Model Context Protocol. Verify availability for each provider and client separately. Keep approval, plan edits and household reads outside the connector.

Generation inside Meal Tally would require a separate API decision. [OpenAI](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) and [Anthropic](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan) manage API usage separately from chat subscriptions. Some plans offer developer credits, including [eligible Google AI plans](https://developers.google.com/profile/help/benefits). A chat login alone does not establish API access or a billing arrangement for Meal Tally.

## Checks before expanding the library

* **Ingredients.** Prioritize gaps reported by households. Check nutrition sources, units, edible weights, purchase yields, preparation state and exclusion tags. For ingredients added by households, design a versioned record with label or source data and explicit review. Preserve older portions, backups and logged meals when a record changes.
* **Recipes.** Review each new built-in with someone familiar with the dish. Check the directions against the ingredients, kitchen-test serving sizes and adjustable ranges, add the recipe image and verify Python and web calculations match. Test missing foods, incorrect weights and duplicate lines as well as a successful import.
* **Portions.** With fixed portions, none of the three trial dinners fit the sample household’s week beginning June 14, 2026. With adjustable amounts and a larger yogurt serving for the lentils, all six samples had at least one optimal swap in that week. Test other households before choosing defaults.
* **Performance.** The [weekly planner](../../web/src/app/regenerate.ts) combines eligible first meals, snacks and dinners. Before filtering, built-in combinations per day would rise from 15 × 12 × 21 = 3,780 to 21 × 18 × 33 = 12,474 at the proposed target. Compare generation time and memory on both Android devices with and without household recipes before shipping each batch.
