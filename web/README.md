# Meal Tally · Cove web pilot

[Desktop view](../docs/web-pilot/desktop.png) · [Phone view](../docs/web-pilot/phone.png) · [Next 14 days](../docs/web-pilot/upcoming.png) · [Two weeks on a phone](../docs/web-pilot/upcoming-phone.png) · [Weekly targets](../docs/web-pilot/week.png) · [Schedule editor](../docs/web-pilot/schedule.png)

## Run locally

Use Node 24 and npm. From the repository root run the following commands.

```powershell
Set-Location web
npm ci
npm run dev
```

Open the local address Vite prints. The pilot starts on the current date in America/Chicago and uses the original fictional profiles and manual targets. Everything recalculates in the browser. There is no account, database or Python service. **Reloading or using Reset sample discards changes.**

## Browse the plan

1. Open **Next 14 days** from **Today** or **Week**. The list starts tomorrow and includes the fourteenth day. Open any meal for the photo, both adults' portions and recipe steps. Close the recipe to resume browsing. Choose a date to see the day's full breakdown.
2. Find a Monday. Adult A has a full fast. Switch to B to see all three meals and the solo portions. **Today** returns to the current day.
3. Open **Week** and switch between **This week**, **Next week** and **In 2 weeks**. Each view shows seven household dinners, the active adult's totals and the daily targets.
4. Pick **Next week** and select **Edit my schedule**. Change A's daily window from noon to 10:30 AM and select **Use schedule**. In the 14-day view, only A's meals for the edited week move earlier. B keeps the original hours.
5. Try Tuesday for A's fast. The editor flags the existing refeed and keeps the previous dates. Changing profiles preserves both drafts. Apply them together with **Use schedule**, or cancel to discard the edits. Infeasible plans cannot be applied. Approximate plans show their shortfalls and require explicit acceptance.

The [original menu](../reference/python/example_week.json) and [two alternate menus](../reference/python/rotations.json) repeat on a three-week cycle anchored to Sunday, June 14, 2026. The planner uses the household date at load or reset. Each menu stays on the same dates as future weeks become current. At a week boundary, the displayed fast uses the adjacent week's actual hours when available. At the outside edges of the preview it assumes the same recurring hours.

Personal profile editing, menu swaps, saving, shopping and prep views, and backup come later.

## Verification

Run `npm run check` in this directory for lint, strict type checks, Vitest, the production build and a local check of the static hosting files. `npm run preview` serves the built files. Neither command deploys anything.

| Suite | What it verifies |
| --- | --- |
| [Golden examples](src/domain/nutrition/fixtures.test.ts) | Reads all 39 cases in the [manifest](../reference/python/tests/fixtures/manifest.json), compares complete results and checks the catalog version and digest. |
| [Stress matrix](src/domain/nutrition/stress.test.ts) | Reconstructs 450 fixed-menu cases from the [1C ledgers](../docs/nutrition-stress-test.md). Checks household outcomes, bag and purchase counts, plus 540 members' budgets, targets, achieved kcal, warnings, shortfalls and failure codes. |
| [Calculation rules](src/domain/nutrition/rules.test.ts) | Checks all 301 valid weekday assignments and rejects collisions. Covers energy rounding, unit validation, clock changes, portion limits, exclusions and confirmed intake. |
| [Calendar](src/app/calendar.test.ts) | Checks the Chicago date, stable rotations across New Year, coverage of every recipe and 21 distinct dinners. |
| [Screen interactions](src/app/App.test.tsx) | Exercises the 14-day range, navigation, both adults, weekly edits, clock changes, fast intervals, reset and cancellation. |

The [nutrition modules](src/domain/nutrition) use exact fractions, integer arithmetic for the portion search, and explicit local dates. The [meal solver](src/domain/nutrition/household.ts) accepts a catalog and week, with an optional cancellation check before each member-day. Each complete plan supplies the servings used to calculate raw bags, shopping quantities and each member's share. The [21-day history module](src/domain/nutrition/calibration.ts) is ready for the later tracking interface.

The [Python catalog](../reference/python/catalog.json) is the single food source. After an intentional catalog change, follow the [fixture review procedure](../docs/fixtures/README.md), run `npm run catalog` and inspect the [generated index](src/domain/catalog/generated.ts). The build rejects a stale index. Test expectations stay out of the browser bundle.

The dev and build commands prepare all [48 meal photos](../docs/web-pilot/photography.md), the local Manrope font and its license. The app loads square thumbnails for lists and larger images for portions and recipes. The build check verifies distinct photos and thumbnails for every catalog ID. Git ignores the generated files in `public/cove/` and `dist/`. The static hosting configuration targets the eventual Cloudflare pilot.
