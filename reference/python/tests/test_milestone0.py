from copy import deepcopy
from fractions import Fraction as Q
from math import ceil

import pytest
from fixture_cases import synthetic
from meal_engine import Candidate, allocate, combine, grid, read, solve, supplies


@pytest.fixture
def example():
    return read("catalog.json"), read("example_week.json")


@pytest.mark.parametrize("exclude", ["fish", None, ["fish "], ["unknown"], [{}]])
def test_invalid_exclusions_block_planning(example, exclude):
    catalog, week = example
    week["members"]["B"]["exclude"] = exclude
    with pytest.raises(ValueError, match="B / exclude"):
        solve(catalog, week)


@pytest.mark.parametrize(
    "mode,count,raw,purchase", [("shared_dinner", 7, 99, 100), ("individual", 13, 102, 104)]
)
def test_spec_week(mode, count, raw, purchase):
    c, w = synthetic()
    w["bagging"] = mode
    result = solve(c, w)
    assert result["status"] == "optimal"
    assert len(result["bags"]) == count
    assert sum(sum(b.portions.values()) for b in result["bags"]) == 79
    assert sum(b.raw for b in result["bags"]) == raw
    assert result["groceries"]["meat"]["buy"] == purchase
    assert result["groceries"]["carb"]["required"] == 85
    assert result["plans"]["A"]["targets"] == [1800, 0, 2250, 1800, 1800, 1800, 2450]
    assert result["plans"]["B"]["targets"] == [2000, 2000, 2500, 2000, 2000, 2000, 2900]
    for name, plan in result["plans"].items():
        for i, day in enumerate(plan["days"]):
            assert day.kcal == plan["targets"][i]
            if not day.kcal:
                assert not day.quantities
                continue
            qty = {key: q for _, key, q in day.quantities}
            assert qty["meat"] == (5 if name == "A" else 7)
            assert qty["carb"] == (5 if name == "A" else [7, 7, 8, 7, 7, 7, 12][i])


@pytest.mark.parametrize("cap,status", [("4.5", "approximate"), (4, "infeasible")])
def test_sunday_protein_cap(cap, status):
    c, w = synthetic()
    del w["members"]["B"]
    c["meals"]["limited"] = deepcopy(c["meals"]["plate"])
    c["meals"]["limited"]["lines"]["meat"].update(base=cap, max=cap)
    w["menu"][0][2] = "limited"
    result = solve(c, w)
    plan = result["plans"]["A"]
    assert result["status"] == status
    if status == "approximate":
        assert plan["days"][0].protein == 106000
        assert abs(plan["days"][0].kcal - 1800) == 25
    else:
        assert plan["reason"] == "PROTEIN_MAX 102 g"
        assert not result["bags"] and not result["groceries"]


@pytest.mark.parametrize(
    "fast,expected",
    [(1, [1213, 0, 1516, 1213, 1212, 1212, 2010]), (None, [1019, 1019, 1273, 1019, 1018, 1018, 2010])],
)
def test_rounding_and_exchange(fast, expected):
    p = {"tdee": 2200, "average": Q(8376, 7), "fast": fast}
    assert allocate(dict(p, feast=6)) == expected
    assert allocate(dict(p, feast=5)) == expected[:5] + expected[5:][::-1]
    with pytest.raises(ValueError):
        allocate(dict(p, feast=6, feast_kcal=2201))
    with pytest.raises(ValueError):
        allocate(dict(p, fast=2, feast=6))


def test_every_personal_schedule():
    p = {"average": 1700, "tdee": 2450}
    for refeed in range(7):
        for fast in [None, *range(7)]:
            for feast in [None, *range(7)]:
                person = dict(p, refeed=refeed, fast=fast, feast=feast)
                active = [d for d in (fast, feast, refeed) if d is not None]
                if len(set(active)) < len(active):
                    with pytest.raises(ValueError, match="distinct"):
                        allocate(person)
                    continue
                days = allocate(person)
                assert sum(days) == 11900
                assert all((kcal == 0) == (day == fast) for day, kcal in enumerate(days))
                if feast is not None:
                    assert days[feast] == 2450
                else:
                    assert days == allocate(dict(person, feast_kcal=99999))
                    assert days[refeed] == max(days)


def test_personal_changes_do_not_move_partner_targets_or_menus():
    c, w = synthetic()
    before = solve(c, w)
    w["members"]["A"].update(fast=None, feast=None)
    assert solve(c, w)["plans"]["B"] == before["plans"]["B"]
    del w["members"]["B"]["feast"]
    w["feast"] = 6
    assert solve(c, w)["plans"]["B"] == before["plans"]["B"]


def test_weekly_combinations():
    def option(error):
        kcal = 1000 + error
        return Candidate(kcal, 0, 0, (0, 0, abs(error), 0, 0, 0, ()), ())

    # Seven locally preferred +30 choices miss the weekly tolerance of 175.
    days = [{1030: option(30)} for _ in range(7)]
    assert combine(days, 7000, 175) is None
    days[-1][960] = option(-40)
    assert sum(p.kcal for p in combine(days, 7000, 175)) == 7140


def test_mediterranean_sample(example):
    c, w = example
    result = solve(c, w)
    assert result["status"] == "optimal"
    sample_meals = {key for row in w["menu"] for key in row}
    assert len(sample_meals) == 14 and len(result["groceries"]) == 30
    for food in c["ingredients"].values():
        assert food["fdc"] and food["description"] and food["state"]
    for recipe in c["meals"].values():
        for k, line in recipe["lines"].items():
            assert k in c["ingredients"]
            grid(line)
    assert len(result["bags"]) == 7
    assert result["bags"][1].portions == {"B": Q("7.5")}
    assert [b.day for b in result["bags"] if b.fish_warning] == [3]
    assert result["groceries"]["chicken"]["required"] == Q("50.5")
    assert result["groceries"]["chicken"]["buy"] == 52
    assert result["groceries"]["yogurt"]["required"] == 4100
    assert result["groceries"]["rice"]["required"] == 2750
    assert result["plans"]["A"]["menu"][1] == ()
    assert result["plans"]["B"]["menu"][1] == tuple(w["menu"][1])
    assert sum(d.kcal for d in result["plans"]["B"]["days"]) == 15400
    assert sum(d.kcal for d in result["plans"]["A"]["days"]) == 11900


@pytest.mark.parametrize("mode", ["shared_dinner", "individual"])
def test_reconcile_food_and_shopping(example, mode):
    c, w = example
    w["bagging"] = mode
    run = solve(c, w)
    check = {}
    assert len(run["bags"]) == (7 if mode == "shared_dinner" else 13)
    for name, plan in run["plans"].items():
        for i, day in enumerate(plan["days"]):
            exact = [Q(0)] * 3
            for slot, key, amount in day.quantities:
                recipe = c["meals"][plan["menu"][i][slot]]
                assert amount in grid(recipe["lines"][key])[0]
                food = c["ingredients"][key]
                for j, nutrient in enumerate(("kcal", "protein", "fiber")):
                    exact[j] += amount * Q(food["gPerUnit"]) * Q(food[nutrient]) / 100
                if "yield" not in food:
                    check[key] = check.get(key, 0) + amount
                else:
                    assert (
                        sum(
                            b.portions.get(name, 0)
                            for b in run["bags"]
                            if b.day == i and b.ingredient == key
                        )
                        == amount
                    )
            assert [int(v * scale + Q(1, 2)) for v, scale in zip(exact, (1, 1000, 1000))] == [
                day.kcal,
                day.protein,
                day.fiber,
            ]
            if day.kcal:
                assert day.protein >= plan["floors"][0] and day.fiber >= plan["floors"][1]
                assert abs(day.kcal - plan["targets"][i]) <= 15
    for b in run["bags"]:
        raw = sum(b.portions.values()) / Q(c["ingredients"][b.ingredient]["yield"])
        assert raw <= b.raw < raw + Q(1, 2)
        check[b.ingredient] = check.get(b.ingredient, 0) + b.raw
    assert set(check) == set(run["groceries"])
    for key, qty in check.items():
        row = run["groceries"][key]
        assert row["required"] == qty == sum(row["shares"].values())
        pack = c["ingredients"][key].get("pack", qty)
        assert row["buy"] == ceil(qty / pack) * pack == qty + row["surplus"]


def test_swap_and_exclusions(example):
    c, w = example
    before = solve(c, w)
    w["members"]["B"]["exclude"] = ["fish"]
    blocked = solve(c, w)
    assert blocked["plans"]["B"]["reason"] == "EXCLUSION_CONFLICT salmon"
    assert blocked["plans"]["A"]["status"] == "optimal"
    assert not blocked["groceries"]
    w["menu"][3][2] = "greek"
    after = solve(c, w)
    assert after["status"] == "optimal"
    assert "salmon" not in after["groceries"]
    assert after["groceries"]["chicken"]["buy"] == 68
    for name in ("A", "B"):
        assert [
            i for i in range(7) if before["plans"][name]["days"][i] != after["plans"][name]["days"][i]
        ] == [3]


def test_bag_compatibility(example):
    c, w = example
    w["members"]["B"].update(daily_18_6=False, dinner_time="20:00")
    plans = solve(c, w)["plans"]
    assert len(supplies(c, w, plans)[0]) == 13


def test_round_once_per_compatible_preparation():
    c, w = synthetic()
    w["members"]["B"] = deepcopy(w["members"]["A"])
    plans = solve(c, w)["plans"]
    shared, _ = supplies(c, w, plans)
    assert shared[0].portions == {"A": 5, "B": 5}
    assert shared[0].raw == Q("12.5")
    # Exercise the grouping step with the same meat in a different preparation.
    c["meals"]["other"] = deepcopy(c["meals"]["plate"])
    plans["B"]["menu"][0] = ("std", "snack", "other")
    split, _ = supplies(c, w, plans)
    assert {b.recipe: b.raw for b in split if b.day == 0} == {"plate": Q("6.5"), "other": Q("6.5")}


@pytest.mark.parametrize("menu,slot", [(None, 0), ([], 0), ([["std", "snack"]], 2)])
def test_missing_personal_selection(menu, slot):
    c, w = synthetic()
    w["members"]["B"].update(mode="independent", menu=menu)
    result = solve(c, w)
    partner = result["plans"]["B"]
    assert (partner["reason"], partner["day"], partner["slot"]) == ("MISSING_SLOT", 0, slot)
    assert result["plans"]["A"]["status"] == "optimal" and not result["groceries"]


def test_approved_tolerances_are_inclusive():
    from meal_engine import day_options

    c, _ = synthetic()
    c["meals"]["std"]["lines"] = {"std": 1}
    for kcal, protein, fiber, expected_bands in [
        (1815, 100, 25, (True, True)),
        (1816, 100, 25, (False, True)),
        (1850, 95, 22, (False, True)),
        (1851, 95, 22, (False, False)),
        (1800, "94.999", 25, (False, False)),
        (1800, 100, "21.999", (False, False)),
    ]:
        c["ingredients"]["std"].update(kcal=kcal, protein=protein, fiber=fiber)
        bands, _ = day_options(c, ("std",), 1800, 100000, 25000, False, False)
        assert tuple(bool(b) for b in bands) == expected_bands


def test_exported_week_reconciles(example, tmp_path):
    from csv import DictReader

    from print_week import audit_files

    c, w = example
    audit_files(tmp_path, c, solve(c, w))

    def rows(filename):
        with (tmp_path / filename).open(encoding="utf8") as f:
            return list(DictReader(f))

    purchased = rows("shopping.csv")
    totals = rows("days.csv")
    portions = rows("portions.csv")
    bags = rows("bags.csv")
    assert len(totals) == 14 and len(bags) == 7 and len(purchased) == 30
    assert all(t["delta_kcal"] == "0" for t in totals)
    assert sum(int(t["actual_kcal"]) for t in totals) == 27300
    for item in purchased:
        k = item["ingredient"]
        used = sum(Q(p["amount"]) for p in portions if p["ingredient"] == k)
        if item["yield"]:
            relevant = [b for b in bags if b["ingredient"] == k]
            assert used == sum(Q(b["A_cooked_oz"]) + Q(b["B_cooked_oz"]) for b in relevant)
            used = sum(Q(b["raw_oz"]) for b in relevant)
        assert Q(item["required"]) == used == Q(item["buy"]) - Q(item["surplus"])
        assert abs(Q(item["A_share"]) + Q(item["B_share"]) - used) <= Q(1, 1000000)
