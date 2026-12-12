"""Audit the exported household JSON directly. No solver or generator imports."""

import json
from collections import Counter, defaultdict
from fractions import Fraction as Q
from math import ceil
from pathlib import Path

import pytest
from stress_audit import grid_values, household_status, nearest, nutrients

DIRECTORY = Path(__file__).parent / "fixtures"
MANIFEST = json.loads((DIRECTORY / "manifest.json").read_bytes())
SEED = json.loads((DIRECTORY / MANIFEST["catalog"]["path"]).read_bytes())
WEEKS = [name for name, op in MANIFEST["cases"].items() if op == "solve"]


def check_servings(catalog, week, name, plan, shares, groups):
    person = week["members"][name]
    mode = "household" if name == week["lead"] else person["mode"]
    strict = plan["status"] == "optimal"
    budget = plan["energy"]["budget"]
    assert len(plan["days"]) == len(plan["targets"]) == len(plan["schedule"]["meal_times"]) == 7
    assert sum(plan["targets"]) == budget
    assert sum(d["kcal"] for d in plan["days"]) == plan["weekly_kcal"]
    assert plan["weekly_kcal"] - budget == plan["delta_kcal"]
    assert abs(plan["delta_kcal"]) <= (105 if strict else Q(budget, 40))
    for i, day in enumerate(plan["days"]):
        fasting = i == person["fast"]
        times = plan["schedule"]["meal_times"][i]
        assert len(day["meals"]) == len(times) == (0 if fasting else 3)
        assert (plan["targets"][i] == 0) == fasting
        sums = [Q(0)] * 3
        for slot, meal in enumerate(day["meals"]):
            shared = mode == "household" or (mode == "dinner_only" and slot == 2)
            recipe = (week if shared else person)["menu"][i][slot]
            template = catalog["meals"][recipe]
            assert recipe == meal["recipe"] and template["slot"] == slot
            assert template["lines"].keys() == meal["quantities"].keys()
            for key, amount in meal["quantities"].items():
                food = catalog["ingredients"][key]
                if person["exclude"]:
                    assert set(person["exclude"]).isdisjoint([key, *food["tags"]])
                qty = Q(amount)
                assert qty in grid_values(template["lines"][key])
                sums = [a + b for a, b in zip(sums, nutrients(food, qty))]
                if qty and "yield" in food:
                    together = week["bagging"] == "shared_dinner" and shared and slot == 2
                    group = i, key, recipe, times[slot], "" if together else name
                    groups[group][name] = qty
                elif qty:
                    shares[key][name] += qty
        assert list(map(nearest, sums)) == [day["kcal"], day["protein_mg"], day["fiber_mg"]]
        assert day["delta_kcal"] == day["kcal"] - plan["targets"][i]
        assert abs(day["delta_kcal"]) <= (15 if strict else 50)
        for field, limit in [("protein", 95), ("fiber", 88)]:
            floor = 0 if fasting else plan[f"{field}_floor_mg"]
            mg = day[f"{field}_mg"]
            assert mg - floor == day[f"delta_{field}_mg"]
            assert mg * 100 >= floor * (100 if strict else limit)


@pytest.mark.parametrize("case", WEEKS)
def test_reconcile_published_quantities(case):
    data = json.loads((DIRECTORY / f"{case}.json").read_bytes())
    inputs, result = data["input"], data["expected"]
    catalog, week = inputs.get("catalog", SEED), inputs["week"]
    if result["status"] == "search_incomplete":
        assert "interrupt_before" in inputs and not any(
            result[k] for k in ("plans", "groceries", "bags")
        )
        return
    assert result["plans"].keys() == week["members"].keys()
    assert result["status"] == household_status({p["status"] for p in result["plans"].values()})
    groups = defaultdict(dict)
    shares = defaultdict(Counter)
    for name, plan in result["plans"].items():
        if plan["status"] == "infeasible":
            assert "reason" in plan and "days" not in plan
        else:
            check_servings(catalog, week, name, plan, shares, groups)
    if result["status"] == "infeasible":
        assert not result["bags"] and not result["groceries"]
        return
    assert len(groups) == len(result["bags"])
    for key, bag in zip(sorted(groups), result["bags"], strict=True):
        i, ingredient, recipe, _, _ = key
        food = catalog["ingredients"][ingredient]
        assert (bag["day"], bag["ingredient"], bag["recipe"]) == (i, ingredient, recipe)
        assert bag["schedule_status"] == "NO_VERIFIED_SCHEDULE" and "timer" not in bag
        assert bag["fish_warning"] == ("fish" in food["tags"])
        assert {p: Q(q) for p, q in bag["portions"].items()} == groups[key]
        raw = {p: amount / Q(food["yield"]) for p, amount in groups[key].items()}
        total = sum(raw.values())
        rounded = Q(bag["raw"])
        assert total <= rounded < total + Q(1, 2) and (2 * rounded).denominator == 1
        for name, amount in raw.items():
            shares[ingredient][name] += amount * rounded / total
    assert shares.keys() == result["groceries"].keys()
    for key, amounts in shares.items():
        row = result["groceries"][key]
        assert {p: Q(q) for p, q in row["shares"].items()} == dict(amounts)
        required = sum(amounts.values())
        assert Q(row["required"]) == required
        pack = Q(catalog["ingredients"][key].get("pack", required))
        assert Q(row["buy"]) == required + Q(row["surplus"]) == ceil(required / pack) * pack
