"""Build the review library and its reproducible audit tables, offline."""

import base64
import csv
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "reference" / "python"))
from meal_engine import DAYS, SLOTS, grid, read, solve
from meal_library import base_serving, examples, recipe_book, swaps, validate_catalog
from print_week import audit_files


def meal_entry(catalog, key, meal):
    portions, (energy, p, f) = base_serving(catalog, key)
    ranges = {}
    for food, line in meal["lines"].items():
        counts, _, _ = grid(line)
        if len(counts) > 1:
            ranges[food] = [float(counts[0]), float(counts[-1]), float(counts[1] - counts[0])]
    return {
        "key": key,
        "name": meal["name"],
        "tier": meal["tier"],
        "slot": meal["slot"],
        "serving": meal["serving"],
        "kcal": energy,
        "protein": p / 1000,
        "fiber": f / 1000,
        "base": {k: float(v) for k, v in portions.items()},
        "ranges": ranges,
        "tags": sorted({tag for k in portions for tag in catalog["ingredients"][k]["tags"]}),
    }


def servings(result, day, slot):
    return {
        m: {k: float(q) for s, k, q in plan["days"][day].quantities if s == slot}
        for m, plan in result["plans"].items()
    }


def shopping_delta(before, after):
    changes = {}
    for k in sorted(before.keys() | after.keys()):
        old, new = [float(record.get(k, {}).get("buy", 0)) for record in (before, after)]
        if old != new:
            changes[k] = [old, new]
    return changes


def blocked_day(plan):
    code, _, bound = plan["reason"].partition(" ")
    explanations = {
        "MAX_ENERGY": "The largest portions reach",
        "MIN_ENERGY": "The smallest portions add up to",
        "MIN_ENERGY_WITH_FLOORS": "Meeting the minimum protein and fiber allowances takes at least",
    }
    if code in explanations:
        i = plan["day"]
        return f"{DAYS[i]} · {explanations[code]} {bound}. The target is {plan['targets'][i]:,} kcal."
    return plan["reason"].replace("_", " ").lower()


def preview_swaps(catalog, week, baseline):
    preview = {k: {} for k in catalog["meals"]}
    counts = Counter()
    with (HERE / "swaps.csv").open("w", encoding="utf8", newline="") as stream:
        out = csv.writer(stream)
        out.writerow(
            [
                "day",
                "slot",
                "original",
                "alternative",
                "status",
                "affected_adults",
                "changed_purchases",
                "notes",
            ]
        )
        for day, menu in enumerate(week["menu"]):
            for slot, current in enumerate(menu):
                preview[current][day] = {"status": "original", "portions": servings(baseline, day, slot)}
                for k, _, result in swaps(catalog, week, day, slot):
                    state = result["status"]
                    counts[state] += 1
                    item = {"status": state, "notes": []}
                    for name, plan in result["plans"].items():
                        if plan["status"] == "infeasible":
                            item["notes"].append(f"Adult {name} · {blocked_day(plan)}")
                        elif plan["status"] == "approximate":
                            for i, d in enumerate(plan["days"]):
                                if not d.kcal:
                                    continue
                                delta = d.kcal - plan["targets"][i]
                                dp, df = d.protein - plan["floors"][0], d.fiber - plan["floors"][1]
                                if abs(delta) > 15 or dp < 0 or df < 0:
                                    item["notes"].append(
                                        f"Adult {name} · {DAYS[i]} · {delta:+d} kcal, {dp / 1000:+g} g protein, {df / 1000:+g} g fiber vs. targets"
                                    )
                    if state != "infeasible":
                        item["portions"] = servings(result, day, slot)
                        item["changes"] = shopping_delta(baseline["groceries"], result["groceries"])
                    preview[k][day] = item
                    out.writerow(
                        [
                            DAYS[day],
                            SLOTS[slot],
                            current,
                            k,
                            state,
                            " ".join(n for n, p in week["members"].items() if p["fast"] != day),
                            len(item["changes"]) if "changes" in item else "",
                            " / ".join(item["notes"]),
                        ]
                    )
            print(DAYS[day], counts, flush=True)
    return preview


def build_data():
    catalog = read("catalog.json")
    validate_catalog(catalog)
    book = recipe_book(catalog)
    meals = [meal_entry(catalog, k, m) for k, m in catalog["meals"].items()]
    weeks = examples()
    profiles = []
    for i, week in enumerate(weeks, 1):
        result = solve(catalog, week)
        if result["status"] != "optimal":
            raise ValueError(f"Week {i} missed its targets")
        if i == 1:
            baseline = result
        else:
            folder = HERE / f"week-{i}"
            folder.mkdir(exist_ok=True)
            audit_files(folder, catalog, result)
        profiles.append(
            {
                "menu": week["menu"],
                "total": {name: sum(d.kcal for d in p["days"]) for name, p in result["plans"].items()},
                "bags": len(result["bags"]),
                "shop": {
                    k: [float(g["required"]), float(g["buy"])] for k, g in result["groceries"].items()
                },
                "quantities": [[servings(result, d, s) for s in range(3)] for d in range(7)],
            }
        )
    return {
        "meals": meals,
        "book": book,
        "foods": catalog["ingredients"],
        "weeks": profiles,
        "swaps": preview_swaps(catalog, weeks[0], baseline),
    }


def package(data):
    from guide import guide
    from recipes import cookbook

    guide(data, HERE / "meal-guide.pdf")
    cookbook(data, HERE / "recipes.pdf")
    assets = HERE.parent / "design" / "assets"
    font = base64.b64encode((assets / "manrope.woff2").read_bytes()).decode()
    page = (HERE / "template.html").read_text(encoding="utf8")
    page = page.replace("__FONT__", font).replace(
        "__LICENSE__", (assets / "manrope-OFL.txt").read_text(encoding="utf8")
    )
    page = page.replace(
        "__DATA__", json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    )
    (HERE / "meal-library.html").write_text(page, encoding="utf8", newline="\n")


if __name__ == "__main__":
    package(build_data())
