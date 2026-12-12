# Meal Tally design studies

[Interactive comparison](meal-tally.html) · [Four-page PDF](design-studies.pdf) · [Today](today.png) · [Schedule](schedule.png) · [Week](week.png) · [Styles](styles.png)

**Cove is the selected design for Meal Tally.** Use the middle study as the reference for the web and Android interfaces. The phone preview opens on Cove. The other two studies remain available for comparison.

Use Manrope throughout, a deep sea-blue header, sky-blue accents and a cool white background. On Today, show the active adult, daily energy, protein and fiber above compact meal rows. The ring shows how the day's planned calories are divided among meals. Selecting a meal opens both adults’ portions side by side.

| Direction | What to evaluate | Type | Ink / Sea / Sky / Canvas / Sun |
| --- | --- | --- | --- |
| Aegean | Does the dinner card make the two portions easy to compare? | Fraunces and DM Sans | `#143961` / `#145EB0` / `#C3E5FA` / `#FFFEFA` / `#F6BC49` |
| Cove | Can you scan all three meals, calories and macros in one glance? The ring divides the day's energy by meal. | Manrope | `#052C47` / `#005A81` / `#93DDF1` / `#F5F9FC` / `#F9D681` |
| Limone | Do the printed-menu typography, arch and tile add character without distracting from the food? | Newsreader and DM Sans | `#193869` / `#244798` / `#CEDFF2` / `#FFF9EB` / `#F1C043` |

## Shared decisions

Use dark ink for reading, sea blue for action, sky blue for groups and standard days, and warm yellow for feast highlights. Day names and switches carry the meaning without relying on color. Use the paper tone behind photography. Pair a compact meal row with an ingredient table that always labels the two adults. Put units next to quantities and distinguish cooked portions from purchase amounts.

The visual language uses a sunrise over a bowl, cobalt illustrations and food photography. The [CSS](styles.css) defines shared roles, component states and responsive behavior. Each theme has a separate type pair, palette, shape and treatment of the Today screen. The interface is a prototype with three primary screens, plus a Styles reference.

## What to try

1. Open the HTML directly. On a wide screen, all three designs share the same preview state. On a phone, select Aegean, Cove or Limone. Tap a meal for both portions.
2. In Schedule, try turning off Adult A's fast. Change A's feast to Thursday. Switch to Adult B and choose Thursday for the fast. The two people can use the same date for different events.
3. Within a profile, choose an occupied weekday to see the conflict message. Move the refeed if Tuesday is needed. Week shows that the daily targets change and each person's budget stays fixed.
4. Reset demo restores the sample. Reloading also clears edits. The prototype does not write to a household or save data.

The sample Tuesday is June 16, 2026. Week previews allocated targets and planned dinner names. Today uses Tuesday's independently calculated portions for the active schedule. A complete weekly portion solve, new shopping totals, and fasting interval validation belong in the planner. A schedule change may make the fixed Tuesday menu infeasible. The preview explains that state instead of displaying the old amounts.

## Rebuild and credits

From the project root run `python docs/design/build_preview.py`. The script uses the existing Python reference to generate 301 valid combinations per member and embeds the data, fonts, images, CSS and script in a single offline HTML file. The PNGs and PDF are snapshots of the original comparison.

The font files and their SIL Open Font Licenses are in [assets](assets/). The skyline, sun and bowl mark, icons and citrus drawing are inline SVG. The three editorial photographs are illustrative. Ingredient tables determine portions. [Image sources and prompts](assets/photography.md).
