# Cove meal photography

The pilot pairs each of the 48 meal IDs with a generated image. The photos illustrate the food. Use the portion table for each adult's actual amounts.

The three [original photographs and prompts](../design/assets/photography.md) cover Greek chicken, lentil salad and banana oat parfait. The other 45 were generated individually with the built-in image generation tool. Their [960 px WebP files](../../web/assets/meals) are the source images for the web app. The [asset script](../../web/scripts/assets.mjs) builds the 192 px square thumbnails and stages all photos locally.

## Generation prompts

Each prompt used this exact template, substituting the second column for `{dish}`.

```text
Use case: photorealistic-natural. Produce ONE landscape 3:2 editorial food photograph for the Mediterranean Meal Tally recipe collection. Dish: {dish}
Style: overhead, appetizing real homemade plating in white hand-thrown ceramic with a thin cobalt painted rim, on sun-bleached limestone with a glimpse of blue-striped linen along one edge. Bright angled coastal sunshine, authentic soft cast shadows and true ingredient colors. Close crop, food fills frame, keep identifying ingredients clustered across the middle horizontal band so the center also reads in a wide banner or square crop. Preserve texture and small imperfections. Only the listed food and accompaniments. Use brown rice, whole-grain bread or pasta, and red sweet peppers wherever those ingredients appear. No additional ingredients, people, text, labels, logos, graphic design, collage or border.
```

| Meal ID and image | Dish |
| --- | --- |
| [`berry`](../../web/assets/meals/berry.webp) | Blueberry oat bowl. A deep swirl of thick Greek yogurt stirred with soft rolled oats and tiny black chia seeds. A generous mound of dusty cobalt fresh blueberries, whole and halved, with chopped toasted walnuts tucked in among the berries. |
| [`pita`](../../web/assets/meals/pita.webp) | Egg + chickpea pita. Two halves of one toasted pita pocket overflowing with folds of soft scrambled eggs, lightly mashed golden chickpeas, dark wilted spinach, juicy diced tomato and small feta crumbles. Show both cut faces across center. |
| [`brunch`](../../web/assets/meals/brunch.webp) | Weekend egg plate. Golden scrambled eggs folded with spinach, fan of avocado, slices of ripe red tomato and toasted pita triangles. At the edge, one little ramekin of yogurt with fresh blueberries. |
| [`banana`](../../web/assets/meals/banana.webp) | Banana + cottage cheese. A small shallow bowl of creamy cottage cheese with glossy white curds, overlapping slices of ripe banana in an arc across the center and a generous scattering of coarsely crushed brown almonds. |
| [`raspberry`](../../web/assets/meals/raspberry.webp) | Raspberry yogurt. Thick plain Greek yogurt with deep ruby streaks of crushed raspberries, a tumble of whole velvety red raspberries, and rustic chopped walnut pieces. Emphasize the marbling. |
| [`lemon`](../../web/assets/meals/lemon.webp) | Lemon chicken. A golden lemon-garlic grilled chicken breast sliced into broad juicy pieces in a row across brown rice, bright green broccoli florets, golden olive oil and a charred lemon wedge. Broccoli and chicken are both clearly visible at center. |
| [`pepper`](../../web/assets/meals/pepper.webp) | Pepper sirloin. Seared sirloin steak cut across the grain, thick slices with rosy brown interiors on a generous bed of quinoa, colorful sautéed strips of vivid red bell peppers and wilted baby spinach with garlic. Peppers strewn across some of the steak. |
| [`shrimp`](../../web/assets/meals/shrimp.webp) | Garlic shrimp. Large peeled coral pink garlicky shrimp with just-seared edges on fluffy brown rice folded with dark green wilted spinach and bright red sweet pepper strips, olive oil and lemon. |
| [`salmon`](../../web/assets/meals/salmon.webp) | Salmon + greens. A beautifully seared coral salmon fillet, lightly flaking, on brown rice with a generous tumble of vibrant broccoli and wilted spinach, glistening with olive oil and a lemon wedge. |
| [`steak`](../../web/assets/meals/steak.webp) | Sirloin + chickpeas. A fan of sliced seared sirloin over brown rice alongside a warm salad of golden chickpeas and diced red bell pepper. Finish with crumbled white feta and dried oregano. Include both the chickpeas and steak at center. |
| [`herb`](../../web/assets/meals/herb.webp) | Oregano chicken. Sliced oregano-roasted chicken breast on fluffy brown rice with glossy wilted spinach, halved ripe cherry tomatoes, crumbled feta and flecks of oregano. Tomato, spinach and cheese on the chicken. |
| [`tuna_toast`](../../web/assets/meals/tuna_toast.webp) | Tuscan tuna toast. Mash half the beans with lemon and oil on warm toast. Top with flaked tuna, the remaining beans, tomato and parsley. |
| [`shakshuka`](../../web/assets/meals/shakshuka.webp) | Chickpea shakshuka. Make a thick tomato and pepper sauce with onion, crushed cumin and paprika. Serve the eggs and chickpeas in the sauce with pita. |
| [`pear_oats`](../../web/assets/meals/pear_oats.webp) | Pear and ricotta oats. Stir cinnamon and ricotta into soft oats. Top with diced pear and chopped walnuts. |
| [`mushroom_oats`](../../web/assets/meals/mushroom_oats.webp) | Savory mushroom oats. Fold garlic mushrooms, wilted spinach and Parmesan into warm oats. Add eggs and serve with an orange. |
| [`frittata`](../../web/assets/meals/frittata.webp) | Zucchini and feta frittata. Fold softened zucchini, onion and feta into a frittata. Serve wedges with pita and a tomato and lentil salad. |
| [`mezze`](../../web/assets/meals/mezze.webp) | Lemon tahini mezze. Blend the chickpeas with tahini and lemon. Serve with pita wedges, cucumber spears, sweet pepper and cottage cheese. |
| [`basil_toast`](../../web/assets/meals/basil_toast.webp) | Tomato and basil crostini. Spread ricotta on crisp toast. Add tomato and torn basil and serve with peppery garlic lentils and spinach. |
| [`orange_chia`](../../web/assets/meals/orange_chia.webp) | Orange pistachio muesli. Combine yogurt with chia and oats. Top with orange segments, chopped dates and pistachios. |
| [`tortilla`](../../web/assets/meals/tortilla.webp) | Spanish potato tortilla. Layer thin potato and onion slices in an egg tortilla. Serve with paprika white beans, garlicky spinach and toast. |
| [`strawberry_toast`](../../web/assets/meals/strawberry_toast.webp) | Strawberry ricotta French toast. Make cinnamon French toast with the bread and eggs. Layer with ricotta and sliced strawberries. Finish with pistachios and banana. |
| [`tuna_pita`](../../web/assets/meals/tuna_pita.webp) | Tuna and avocado pita platter. Fill the pitas with lemony tuna, avocado and cucumber. Serve with a parsley and chickpea salad dressed with tahini. |
| [`ricotta_berries`](../../web/assets/meals/ricotta_berries.webp) | Strawberry ricotta cup. Whip ricotta with cinnamon. Spoon in the strawberries and finish with chopped pistachios. |
| [`pea_dip`](../../web/assets/meals/pea_dip.webp) | Lemon hummus and pita. Mash chickpeas with tahini, lemon and crushed cumin. Scoop with the cucumber and warm pita wedges. |
| [`olive_cottage`](../../web/assets/meals/olive_cottage.webp) | Savory cottage cheese bowl. Spoon cucumber, tomato and olives over cottage cheese. Sprinkle with oregano and serve with toast. |
| [`date_boats`](../../web/assets/meals/date_boats.webp) | Walnut and date boats. Split and pit the dates. Fill with ricotta and walnut pieces. Serve any extra filling with orange slices. |
| [`egg_toast`](../../web/assets/meals/egg_toast.webp) | Avocado egg toast. Spread lemony smashed avocado onto toast. Top with sliced egg, paprika and parsley. |
| [`pear_cottage`](../../web/assets/meals/pear_cottage.webp) | Cinnamon pear cottage cheese. Toss pear slices with cinnamon. Serve alongside cottage cheese and walnuts. |
| [`bean_dip`](../../web/assets/meals/bean_dip.webp) | Basil white bean dip. Mash white beans with garlic, lemon, basil and oil. Add grated Parmesan and serve with pepper strips. |
| [`tahini_oats`](../../web/assets/meals/tahini_oats.webp) | Banana tahini breakfast bites. Mash banana with tahini, oats, chia and cinnamon. Shape into small bites and pair with strawberries. |
| [`orange_crunch`](../../web/assets/meals/orange_crunch.webp) | Orange and almond yogurt. Layer orange segments, oats, yogurt and chopped dates. Add the almonds for crunch. |
| [`shawarma`](../../web/assets/meals/shawarma.webp) | Shawarma chicken tabbouleh. Toss bulgur with tomato, cucumber, plenty of parsley and lemon. Add sliced chicken seasoned with paprika and crushed cumin. Drizzle with tahini. |
| [`chicken_pasta`](../../web/assets/meals/chicken_pasta.webp) | Chicken and basil pasta. Coat the pasta in a sauce of tomato, garlic and basil. Toss in chicken and zucchini and finish with Parmesan. |
| [`chicken_tray`](../../web/assets/meals/chicken_tray.webp) | Paprika chicken and potatoes. Roast potato wedges with red peppers, onion, paprika and garlic. Top with chicken and lemony parsley. |
| [`chicken_caponata`](../../web/assets/meals/chicken_caponata.webp) | Chicken with eggplant caponata. Spoon a warm relish of eggplant, tomato, olives, onion and lemon over the chicken. Serve with quinoa and basil. |
| [`salmon_citrus`](../../web/assets/meals/salmon_citrus.webp) | Orange and pistachio salmon. Flake salmon over bulgur and spinach. Add orange segments and chopped pistachios. Dress with lemon and olive oil. |
| [`salmon_potato`](../../web/assets/meals/salmon_potato.webp) | Salmon with lemon potato salad. Dress warm potatoes and white beans with lemon, oil and parsley. Fold in cucumber and olives. Lay the salmon on top. |
| [`shrimp_saganaki`](../../web/assets/meals/shrimp_saganaki.webp) | Shrimp saganaki. Nestle shrimp in a thick tomato, garlic and oregano sauce. Crumble the feta over the top and serve with bulgur. |
| [`shrimp_pasta`](../../web/assets/meals/shrimp_pasta.webp) | Lemon shrimp pasta. Toss shrimp and whole wheat pasta with long zucchini ribbons, garlic, lemon, parsley and oil. Scatter toasted almonds over the top. |
| [`steak_tagliata`](../../web/assets/meals/steak_tagliata.webp) | Sirloin tagliata. Fan thin slices of sirloin over spinach and tomatoes. Add shaved Parmesan and lemon. Serve with oregano potatoes. |
| [`steak_tahini`](../../web/assets/meals/steak_tahini.webp) | Sirloin with tahini and mushrooms. Spoon browned mushrooms and onion over bulgur with strips of sirloin. Finish with a lemon tahini sauce and parsley. |
| [`tuna_pasta`](../../web/assets/meals/tuna_pasta.webp) | Sicilian tuna pasta. Fold the drained tuna into a tomato and olive sauce with garlic and parsley. Toss with pasta and a squeeze of lemon. |
| [`stuffed_pepper`](../../web/assets/meals/stuffed_pepper.webp) | Lentil and feta stuffed peppers. Fill sweet peppers with lentils, quinoa, tomatoes, garlic and oregano. Top with feta. Serve any extra filling alongside. |
| [`eggplant_pasta`](../../web/assets/meals/eggplant_pasta.webp) | Eggplant and ricotta pasta bake. Layer pasta with roasted eggplant, wilted spinach, tomato and basil. Dot with ricotta and finish with Parmesan. |
| [`bean_skillet`](../../web/assets/meals/bean_skillet.webp) | White bean and egg skillet. Simmer white beans with tomatoes, cumin, garlic and spinach. Add eggs and serve with crisp whole wheat toast. |
