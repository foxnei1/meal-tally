from collections import Counter
from copy import deepcopy
from fractions import Fraction as Q
from math import ceil

import pytest
from meal_engine import read, solve
from meal_library import base_serving, examples, recipe_book, swaps, validate_catalog


@pytest.fixture
def catalog():
    return read("catalog.json")


def test_inventory(catalog):
    validate_catalog(catalog)
    meals = catalog["meals"]
    assert len(catalog["ingredients"]) == 54
    assert Counter(m["tier"] for m in meals.values()) == {"A": 11, "B": 4, "C": 12, "D": 21}
    assert {k for m in meals.values() for k in m["lines"]} == set(catalog["ingredients"])
    menus = [row for w in examples() for row in w["menu"]]
    assert len(menus) == len({row[2] for row in menus}) == 21
    assert {key for row in menus for key in row} == set(meals)
    for key in meals:
        amounts, (kcal, protein, fiber) = base_serving(catalog, key)
        assert set(amounts) == set(meals[key]["lines"])
        assert min(kcal, protein, fiber) > 0
    # Independent check of tomato, quinoa and cooked chicken quantities and totals.
    amounts, totals = base_serving(catalog, "greek")
    assert (amounts["tomato"], amounts["quinoa"], amounts["chicken"]) == (100, 200, 6)
    assert totals[0] == 745


def test_personal_snack_limit_alternatives(catalog):
    expected = {
        "oat_snack": ("oats", Q("578.02"), Q("464.32")),
        "orange_crunch": ("date", Q("505.75"), Q("478.05")),
    }
    for key, meal in catalog["meals"].items():
        if meal["tier"] != "C":
            continue
        minimum = {
            food: line["min"] if isinstance(line, dict) else line for food, line in meal["lines"].items()
        }

        def energy(amounts):
            foods = catalog["ingredients"]
            return sum(
                Q(qty) * Q(foods[k]["gPerUnit"]) * Q(foods[k]["kcal"]) / 100
                for k, qty in amounts.items()
            )

        if key not in expected:
            assert energy(minimum) <= 500
            continue
        item, regular, small = expected[key]
        assert energy(minimum) == regular
        assert meal["smallerPortion"] == {"food": item, "amount": 20}
        assert energy({**minimum, item: 20}) == small


def test_kitchen_directions_stand_alone(catalog):
    methods = recipe_book(catalog)["recipes"]
    instructions = {
        key: " ".join(step["text"] for step in method["steps"]) for key, method in methods.items()
    }
    for key in ["frittata", "tortilla", "strawberry_toast", "pita", "brunch"]:
        assert "160°F (71°C)" in instructions[key]
        assert "thermometer" in methods[key]["tools"]
    for key in ["egg_toast", "lentil"]:
        assert "saucepan" in methods[key]["tools"].lower()
        assert "whites and yolks are firm" in instructions[key]
        assert "10–12 minutes" in instructions[key]
    for key in ["chicken_tray", "steak_tagliata", "eggplant_pasta"]:
        assert "425°F (220°C)" in instructions[key]
    assert "375°F (190°C)" in instructions["eggplant_pasta"]
    assert "165°F (74°C)" in instructions["eggplant_pasta"]
    assert "separate" in instructions["bean_skillet"]
    assert "separate" in instructions["salmon_potato"]
    assert "each diner" in instructions["shawarma"]
    for key in ["berry", "pear_oats", "mushroom_oats", "oat_snack", "orange_crunch"]:
        first = methods[key]["steps"][0]["text"]
        assert "dry oats per diner" in first and "cook each portion separately" in first, key
    assert "simmer each portion separately" in instructions["tortilla"]
    assert "nonstick" in methods["tortilla"]["tools"]
    for key in ["shakshuka", "bean_skillet", "tortilla"]:
        assert "parallel" in instructions[key], key
        assert "per diner" in methods[key]["tools"], key
    assert "each diner’s own" in instructions["basil_toast"]
    for key in ["lemon", "salmon"]:
        steam = methods[key]["steps"][0]["text"]
        assert "¼ cup water" in steam and "medium heat" in steam and "4–6 minutes" in steam
    assert "4 hours or overnight" in instructions["orange_chia"]
    assert "20–30 minutes" in instructions["tahini_oats"]
    assert "Toast the bread" in instructions["olive_cottage"]
    assert "Reserve half" in methods["salmon_potato"]["steps"][1]["text"]
    assert "reserved dressing" in methods["salmon_potato"]["steps"][-1]["text"]
    assert "Split a shared pan of tomato sauce evenly among bowls" in instructions["stuffed_pepper"]
    assert instructions["shawarma"].index("Toast whole cumin") < instructions["shawarma"].index("crush")
    for key, meal in catalog["meals"].items():
        if "pita" in meal["lines"]:
            assert "dry skillet" in instructions[key] and "skillet" in methods[key]["tools"]
        if "orange" in meal["lines"]:
            assert "Weigh the peeled orange" in instructions[key]
        if meal["tier"] == "D":
            assert any(
                cue in instructions[key]
                for cue in ("diner", "each plate", "per plate", "separate", "at a time")
            ), key


@pytest.mark.parametrize("defect", ["tag", "source", "tier", "step", "piece", "yield", "food"])
def test_reject_bad_seeds(catalog, defect):
    chicken = catalog["ingredients"]["chicken"]
    meals = catalog["meals"]
    if defect == "tag":
        del chicken["tags"]
    if defect == "source":
        chicken["fdc"] = 0
    if defect == "tier":
        meals["tuna_toast"]["tier"] = "D"
    if defect == "step":
        meals["shawarma"]["lines"]["chicken"]["step"] = 0
    if defect == "piece":
        meals["frittata"]["lines"]["egg"] = "3/2"
    if defect == "yield":
        chicken["yield"] = "1.1"
    if defect == "food":
        del catalog["ingredients"]["cumin"]
    with pytest.raises(ValueError):
        validate_catalog(catalog)


def test_component_prep_and_shared_oil(catalog):
    book = recipe_book(catalog)
    prep = book["prep"]
    components = prep["components"]
    assert "165°F (74°C)" in components["chicken"]
    assert "145°F (63°C)" in components["steak"] and "rest at least 3 minutes" in components["steak"]
    assert "145°F (63°C)" in components["salmon"]
    for seafood in ["salmon", "shrimp"]:
        assert "remove vacuum packaging before refrigerator thawing" in components[seafood]
    assert "opaque throughout" in components["shrimp"]
    assert "black pepper" in prep["seasoning"] and "0.5 g" in prep["spices"]
    assert "0.25 g" in prep["spices"] and "cut off the listed share" in prep["pita"]
    assert "through yolk and white" in prep["egg"] and "fraction of a beaten egg" in prep["egg"]
    assert "2 hours" in prep["storage"] and "1 hour above 90°F" in prep["storage"]
    assert "equal portions" in prep["shared"] and "separate pans" in prep["shared"]
    oil_pans = {
        "pepper", "shrimp", "steak", "chicken_pasta", "chicken_caponata",
        "shrimp_saganaki", "shrimp_pasta", "steak_tahini", "tuna_pasta",
    }
    for key, method in book["recipes"].items():
        steps = " ".join(step["text"] for step in method["steps"])
        if key in oil_pans:
            oil_step = next(step["text"] for step in method["steps"] if "oil" in step["uses"])
            assert catalog["meals"][key]["lines"]["oil"]["min"] == 1
            assert "only for equal portions with 1 tsp oil each" in oil_step, key
            assert "Otherwise cook separately" in oil_step and "the smaller amount listed" in oil_step, key
            assert steps.index(oil_step) < steps.index("Split a shared pan") < steps.index("remaining oil")
        if "dry oats per diner" in steps:
            assert "20 g or less" in steps
        if key in {"greek", "herb", "salmon_citrus"}:
            assert "Two covered saucepans" in method["tools"]
            assert "chilled, or reheat leftovers" in steps


# Classify by recipe and ingredient, even when the directions omit the word "reheat".
# All other cooked components need an explicit, separate saucepan step.
UNHEATED = {
    "chickpeas": {"pita", "mezze", "tuna_pita", "pea_dip"},
    "lentils": {"lentil", "frittata"},
    "beans": {"tuna_toast", "bean_dip", "salmon_potato"},
    "bulgur": {"shawarma"},
    "chicken": {"shawarma"},
}
SKILLET = {
    "steak": "chickpeas",
    "shakshuka": "chickpeas",
    "tortilla": "beans",
    "bean_skillet": "beans",
}


def test_cooked_component_equipment(catalog):
    book = recipe_book(catalog)
    assert "food thermometer" in book["prep"]["kit"]
    assert "covered saucepan" in book["prep"]["cooked"]
    for key, method in book["recipes"].items():
        pans = []
        for step in method["steps"]:
            text = step["text"].lower()
            for food in set(step["uses"]) & book["prep"]["components"].keys():
                if SKILLET.get(key) == food:
                    continue
                if key in UNHEATED.get(food, ()):
                    assert "hot cooked" not in text and "warm cooked" not in text, (key, food)
                    continue
                assert "reheat" in text and "165°f (74°c)" in text, (key, food)
                pans.append(food)
        if pans:
            assert len(pans) <= 2, (key, pans)
            expected = "two covered saucepans" if len(pans) == 2 else "covered saucepan"
            assert expected in method["tools"].lower(), (key, pans)


@pytest.mark.parametrize("key,food", SKILLET.items())
def test_heat_legumes_in_the_skillet(catalog, key, food):
    method = recipe_book(catalog)["recipes"][key]
    assert "skillet" in method["tools"].lower()
    text = next(step["text"] for step in method["steps"] if food in step["uses"]).lower()
    assert "hot cooked" not in text and "warm cooked" not in text
    # Heat the legumes after adding them, before plating or adding eggs.
    after = text.split(food, 1)[1]
    assert "simmer" in after or "stir" in after
    assert "minutes" in after and "165°f (74°c)" in after


def test_reheating_step_order(catalog):
    recipes = recipe_book(catalog)["recipes"]
    lentils = recipes["basil_toast"]["steps"][0]["text"]
    assert lentils.index("Reheat") < lentils.index("Fold in")
    citrus = recipes["salmon_citrus"]["steps"]
    assert [i for i, step in enumerate(citrus) if "salmon" in step["uses"]] == [2]
    assert "salmon" not in citrus[1]["text"].lower()
    assert "Weigh and flake" in citrus[2]["text"]
    assert all("165°F (74°C)" in step["text"] for step in citrus[1:])


@pytest.mark.parametrize("defect", ["missing", "stale", "ingredient", "duplicate", "empty", "prep"])
def test_recipe_coverage(catalog, defect):
    book = recipe_book(catalog)
    recipes = book["recipes"]
    assert len(recipes) == 48
    method = recipes["shawarma"]
    if defect == "missing":
        del recipes["berry"]
    if defect == "stale":
        catalog["meals"]["shawarma"]["version"] += 1
    if defect == "ingredient":
        method["steps"][0]["uses"][0] = "rice"
    if defect == "duplicate":
        method["steps"][0]["uses"].append("chicken")
    if defect == "empty":
        method["steps"][0]["text"] = " "
    if defect == "prep":
        del book["prep"]["components"]["chicken"]
    with pytest.raises(ValueError):
        recipe_book(catalog, book)


@pytest.mark.parametrize("index", [1, 2])
@pytest.mark.parametrize("mode", ["shared_dinner", "individual"])
def test_new_week_reconciliation(catalog, index, mode):
    week = examples()[index]
    week["bagging"] = mode
    run = solve(catalog, week)
    assert run["status"] == "optimal"
    assert len(run["groceries"]) == [0, 42, 39][index]
    required = Counter()
    plated = Counter()
    for name, plan in run["plans"].items():
        assert abs(sum(d.kcal for d in plan["days"]) - sum(plan["targets"])) <= 105
        for i, pick in enumerate(plan["days"]):
            if i == week["members"][name]["fast"]:
                assert not pick.quantities and not pick.kcal
                continue
            assert abs(plan["targets"][i] - pick.kcal) <= 15
            assert pick.protein >= plan["floors"][0] and pick.fiber >= plan["floors"][1]
            raw = [Q(0)] * 3
            for slot, k, q in pick.quantities:
                food = catalog["ingredients"][k]
                if "yield" in food:
                    plated[i, name, k] += q
                else:
                    required[k] += q
                for j, field in enumerate(("kcal", "protein", "fiber")):
                    raw[j] += q * Q(food["gPerUnit"]) * Q(food[field]) / 100
            assert [int(n * scale + Q(1, 2)) for n, scale in zip(raw, [1, 1000, 1000])] == [
                pick.kcal,
                pick.protein,
                pick.fiber,
            ]
    for bag in run["bags"]:
        assert bag.ingredient != "tuna"
        assert mode == "shared_dinner" or len(bag.portions) == 1
        assert bag.fish_warning == (bag.ingredient == "salmon")
        for diner, q in bag.portions.items():
            assert plated.pop((bag.day, diner, bag.ingredient)) == q
        assert bag.raw == Q(
            ceil(2 * sum(bag.portions.values()) / Q(catalog["ingredients"][bag.ingredient]["yield"])), 2
        )
        required[bag.ingredient] += bag.raw
    assert not plated
    assert set(required) == set(run["groceries"])
    for k, row in run["groceries"].items():
        pack = catalog["ingredients"][k].get("pack", required[k])
        assert required[k] == row["required"] == sum(row["shares"].values())
        assert row["buy"] == required[k] + row["surplus"] == ceil(required[k] / pack) * pack


def test_swaps_recheck_shared_exclusions_without_mutating(catalog):
    week = examples()[0]
    week["members"]["B"]["exclude"] = ["sesame"]
    original = deepcopy(week)
    results = {k: (edited, run) for k, edited, run in swaps(catalog, week, 3, 2)}
    assert len(results) == 20
    assert results["shawarma"][1]["plans"]["B"]["reason"] == "EXCLUSION_CONFLICT tahini"
    assert not results["shawarma"][1]["groceries"]
    assert results["stuffed_pepper"][1]["status"] == "approximate"
    edited, run = results["greek"]
    assert run == solve(catalog, edited) and run["groceries"]["chicken"]["buy"] == 68
    assert week == original


def test_private_and_shared_slots(catalog):
    w = examples()[0]
    b = w["members"]["B"]
    b.update(mode="dinner_only", menu=deepcopy(w["menu"]))
    b["menu"][1][2] = "herb"
    key, edit, run = next(swaps(catalog, w, 1, 0, member="B", tier="B"))
    assert catalog["meals"][key]["tier"] == "B"
    assert edit["menu"] == w["menu"] and edit["members"]["B"]["menu"][1][0] == key
    assert run == solve(catalog, edit)
    # Only B eats Monday. A's exclusion does not block B's shared dinner.
    w["members"]["A"]["exclude"] = ["sesame"]
    key, edit, run = next(r for r in swaps(catalog, w, 1, 2, member="B") if r[0] == "shawarma")
    assert edit["menu"][1][2] == key and edit["members"]["B"]["menu"][1][2] == "herb"
    assert run["status"] == "optimal"
    b["fast"] = 1
    assert list(swaps(catalog, w, 1, 2)) == []
