"""Catalog checks, base servings and household-aware menu substitutions."""

import argparse
from collections import Counter
from copy import deepcopy
from fractions import Fraction as Q
from functools import lru_cache
from pathlib import Path

from energy import review_text
from meal_engine import (
    DAYS,
    SLOTS,
    coefficients,
    day_options,
    grid,
    read,
    rounded,
    solve,
)


def validate_catalog(catalog):
    """Check the canonical seed, including meals outside the sample rotations."""
    if not catalog["version"] or not catalog["source"] or not catalog["url"]:
        raise ValueError("Missing catalog version or source")
    ingredients = catalog["ingredients"]
    for key, food in ingredients.items():
        if not (
            key.isascii()
            and food["name"]
            and food["version"]
            and food["fdc"]
            and food["description"]
            and food["aisle"]
        ):
            raise ValueError(f"{key}: incomplete ingredient record")
        if not isinstance(food.get("tags"), list) or not all(
            isinstance(t, str) and t for t in food["tags"]
        ):
            raise ValueError(f"{key}: missing or invalid tags")
        if food["unit"] not in {"oz", "each", "g", "tsp", "slice"} or food["state"] not in {
            "raw",
            "cooked",
            "drained",
            "as sold",
        }:
            raise ValueError(f"{key}: unsupported unit or state")
        if Q(food.get("pack", 1)) <= 0 or (food["unit"] == "g" and Q(food["gPerUnit"]) != 1):
            raise ValueError(f"{key}: invalid conversion or pack")
        coefficients(food)
        if ("yield" in food or food["unit"] == "oz") and not (
            food["unit"] == "oz" and food["state"] == "cooked" and 0 < Q(food.get("yield", 0)) <= 1
        ):
            raise ValueError(f"{key}: invalid raw yield")

    seen = set()
    for key, meal in catalog["meals"].items():
        if not (
            key.isascii() and meal["version"] and meal["serving"] and meal["lines"] and meal["name"]
        ):
            raise ValueError(f"{key}: incomplete meal")
        if meal["name"].casefold() in seen:
            raise ValueError(f"{key}: duplicate name")
        seen.add(meal["name"].casefold())
        if (
            meal["tier"] not in catalog["tiers"]
            or meal["slot"] != {"A": 0, "B": 0, "C": 1, "D": 2}[meal["tier"]]
        ):
            raise ValueError(f"{key}: wrong tier for slot")
        if "smallerPortion" in meal:
            small = meal["smallerPortion"]
            item = small["food"]
            base = meal["lines"].get(item)
            if (
                meal["slot"] != 1
                or not isinstance(base, int)
                or ingredients[item]["unit"] != "g"
                or not 0 < small["amount"] < base
            ):
                raise ValueError(f"{key}: invalid smaller snack portion")
        for item, line in meal["lines"].items():
            if item not in ingredients:
                raise ValueError(f"{key}: missing ingredient {item}")
            quantities, base, _ = grid(line)
            if quantities[base] <= 0:
                raise ValueError(f"{key}: missing base portion for {item}")
            if ingredients[item]["unit"] in {"each", "slice"} and any(
                q.denominator != 1 for q in quantities
            ):
                raise ValueError(f"{key}: fractional count for {item}")


def recipe_book(catalog, book=None):
    """Bind each draft to its meal version. First use accounts for each ingredient once."""
    if book is None:
        book = read("recipes.json")
    recipes = book["recipes"]
    if not book["version"] or book["status"] != "draft" or recipes.keys() != catalog["meals"].keys():
        raise ValueError("Missing or unexpected recipe, version or draft status")
    components = book.get("prep", {}).get("components", {})
    cooked = {k for k, food in catalog["ingredients"].items() if food["state"] == "cooked"}
    if components.keys() != cooked or any(not text.strip() for text in components.values()):
        raise ValueError("Supply preparation instructions for each cooked ingredient")
    for key, method in recipes.items():
        meal = catalog["meals"][key]
        if method["mealVersion"] != meal["version"]:
            raise ValueError(f"{key}: recipe belongs to another meal version")
        if (
            not method["tools"].strip()
            or not method["steps"]
            or any(not step["text"].strip() for step in method["steps"])
        ):
            raise ValueError(f"{key}: missing equipment or directions")
        first_uses = Counter(k for step in method["steps"] for k in step["uses"])
        if first_uses != Counter(meal["lines"].keys()):
            raise ValueError(f"{key}: ingredients in directions differ from meal")
    return book


def base_serving(catalog, recipe):
    """Return quantities in catalog units and nutrients for one unscaled serving."""
    totals = [Q(0)] * 3
    amounts = {}
    for key, line in catalog["meals"][recipe]["lines"].items():
        options, base, _ = grid(line)
        amounts[key] = options[base]
        for i, value in enumerate(coefficients(catalog["ingredients"][key])):
            totals[i] += value * options[base]
    return amounts, tuple(rounded(value) for value in totals)


def examples():
    week = read("example_week.json")
    return [week, *[{**deepcopy(week), **menu} for menu in read("rotations.json")]]


def shared_slot(week, member, slot):
    mode = week["members"][member]["mode"]
    return member == week["lead"] or mode == "household" or (mode == "dinner_only" and slot == 2)


def swaps(catalog, week, day, slot, *, member=None, tier=None):
    """Yield (recipe ID, preview week, solver result) for a single edit, including failures.

    The lead edits the household menu, even on a lead fast day. An independent
    member edits their own slots. Inputs and all other selections are preserved.
    """
    if day not in range(7) or slot not in range(3):
        raise ValueError("Invalid day or slot")
    member = member or week["lead"]
    shared = shared_slot(week, member, slot)
    if shared:
        diners = [m for m in week["members"] if shared_slot(week, m, slot)]
        original = week["menu"][day][slot]
    else:
        diners = [member]
        original = week["members"][member]["menu"][day][slot]
    if not any(week["members"][m].get("fast") != day for m in diners):
        return
    if tier and tier not in catalog["tiers"]:
        raise ValueError("Unknown tier")

    # Cache only inside this search. All other days still participate in the
    # weekly optimization, including when a new candidate misses a daily goal.
    @lru_cache(maxsize=64)
    def cached(*args):
        return day_options(catalog, *args)

    def options(_catalog, *args):
        return cached(*args)

    for key, recipe in sorted(catalog["meals"].items()):
        if key == original or recipe["slot"] != slot or (tier and recipe["tier"] != tier):
            continue
        candidate = deepcopy(week)
        source = candidate if shared else candidate["members"][member]
        source["menu"][day][slot] = key
        yield key, candidate, solve(catalog, candidate, options_for_day=options)


def main():
    parser = argparse.ArgumentParser(description="Preview a single meal change for one household.")
    parser.add_argument("day", choices=DAYS)
    parser.add_argument("slot", choices=["first", "snack", "dinner"])
    parser.add_argument("--rotation", type=int, default=1, choices=range(1, len(examples()) + 1))
    parser.add_argument("--tier", choices=list("ABCD"))
    parser.add_argument("--member")
    parser.add_argument("--week", type=Path, help="Local household week JSON")
    args = parser.parse_args()
    week = read(args.week.resolve()) if args.week else examples()[args.rotation - 1]
    catalog = read("catalog.json")
    validate_catalog(catalog)
    day = DAYS.index(args.day)
    slot = ["first", "snack", "dinner"].index(args.slot)
    print(DAYS[day], SLOTS[slot], " / one change to", week.get("title", "local menu"))
    for recipe, _, result in swaps(catalog, week, day, slot, member=args.member, tier=args.tier):
        if result["status"] == "infeasible":
            continue
        print(recipe, catalog["meals"][recipe]["name"], result["status"])
        for plan in result["plans"].values():
            for warning in plan["warnings"]:
                print("  Review", review_text(warning))
        if result["status"] == "approximate":
            for name, plan in result["plans"].items():
                for i, pick in enumerate(plan["days"]):
                    if not pick.kcal:
                        continue
                    dp = pick.protein - plan["floors"][0]
                    df = pick.fiber - plan["floors"][1]
                    diff = pick.kcal - plan["targets"][i]
                    if abs(diff) > 15 or dp < 0 or df < 0:
                        print(
                            f"  {name} {DAYS[i]}  {diff:+d} kcal, {dp / 1000:+g} g protein, {df / 1000:+g} g fiber"
                        )


if __name__ == "__main__":
    main()
