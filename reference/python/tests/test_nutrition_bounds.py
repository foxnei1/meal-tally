"""Stress coverage, independent boundary checks and small exhaustive search oracles."""

from fractions import Fraction as Q
from itertools import product
from random import Random

import pytest
from meal_engine import Candidate, SearchStats, combine, day_options, read, solve
from stress import OUT, matrix, write_csv
from stress_audit import Auditor, week_status
from stress_cases import cases, households
from stress_library import candidate_menus, meal_ranges


def test_matrix_coverage():
    singles = [ms["A"] for k, _, ms in households() if k.startswith("S")]
    pairs = [ms for k, _, ms in households() if k.startswith("P")]
    assert len(singles) == 120 and len(pairs) == 30
    assert len({tuple(p["biometrics"].values()) for p in singles}) == 120
    assert (
        len(
            {
                (
                    p["A"]["biometrics"]["weight_lb"],
                    p["B"]["biometrics"]["weight_lb"],
                    p["A"]["biometrics"]["age"],
                )
                for p in pairs
            }
        )
        == 30
    )
    for group in [singles, [m for pair in pairs for m in pair.values()]]:
        assert {p["goal_mode"] for p in group} == {"manual_average", "loss_rate"}
        assert {p["biometrics"]["equation"] for p in group} == {"male", "female"}
        assert {p["biometrics"]["activity"] for p in group} == {"1.2", "1.375", "1.55", "1.725"}
        assert {Q(p["loss_lb_per_week"]) for p in group if "loss_lb_per_week" in p} == {
            Q(1, 2),
            1,
            Q(3, 2),
            2,
        }
        for field, limits in [("height_in", (60, 78)), ("weight_lb", (115, 320))]:
            values = [p["biometrics"][field] for p in group]
            assert (min(values), max(values)) == limits
    assert any(
        pair["A"]["biometrics"]["weight_lb"] == 115 and pair["B"]["biometrics"]["weight_lb"] == 320
        for pair in pairs
    )
    assert all(p["A"]["biometrics"]["height_in"] != p["B"]["biometrics"]["height_in"] for p in pairs)
    assert {p["fast"] for p in singles} == {None, *range(7)}
    assert {p["feast"] for p in singles} == {None, *range(7)}
    assert {w["bagging"] for *_, w in cases()} == {"individual", "shared_dinner"}
    using = {recipe for *_, w in cases() for row in w["menu"] for recipe in row}
    assert using == read("catalog.json")["meals"].keys()


def test_exhaustive_weekly_order_including_tied_daily_choices():
    # Enumerate every full week without retaining or pruning partial totals.
    rng = Random(31)
    budget = 7000
    for _ in range(45):
        days = []
        for i in range(7):
            options = {}
            for k, delta in enumerate(rng.sample([-40, -15, -5, 5, 15, 40], 3)):
                score = (
                    rng.randrange(2),
                    rng.randrange(2),
                    abs(delta),
                    rng.randrange(5),
                    -k if i == 2 else 0,
                    -k if i == 6 else 0,
                    (k,),
                )
                options[1000 + delta] = Candidate(1000 + delta, 0, 0, score, ())
            days.append(options)
        limit = rng.choice([0, 5, 35, 175])

        def rank(week):
            costs = [sum(d.score[j] for d in week) for j in range(6)]
            return (
                *costs[:3],
                abs(sum(d.kcal for d in week) - budget),
                *costs[3:],
                tuple(d.score[6][0] for d in week),
            )

        feasible = (
            picks
            for picks in product(*(d.values() for d in days))
            if abs(sum(d.kcal for d in picks) - budget) <= limit
        )
        assert combine(days, budget, limit) == min(feasible, key=rank, default=None)


def test_exhaustive_tiny_grid_with_thirds_and_fixed_food():
    foods = {}
    meals = {}
    for slot, (k, kcal, protein, fiber) in enumerate(
        [("a", 99, 12, 2), ("b", 99, 6, 4), ("c", 600, 6, 5)]
    ):
        foods[k] = {
            "gPerUnit": 100,
            "kcal": kcal,
            "protein": protein,
            "fiber": fiber,
            "unit": "unit",
            "state": "cooked",
        }
        line = (
            1
            if slot == 2
            else {
                "min": 0,
                "step": "1/3",
                "base": "2/3",
                "max": 1,
                "role": ["carb_lever", "fat_lever"][slot],
            }
        )
        meals[k] = {"lines": {k: line}}
    catalog = {"ingredients": foods, "meals": meals}
    for target, refeed, feast in product([600, 675, 700, 760], [True, False], [True, False]):
        tables, _ = day_options(catalog, ("a", "b", "c"), target, 14000, 8000, refeed, feast)
        for band, table in enumerate(tables):
            best = {}
            for a, b in product(range(4), repeat=2):
                kcal = 600 + 33 * (a + b)
                p = 6000 + 4000 * a + 2000 * b
                f = 5000 + (2000 * a + 4000 * b + 1) // 3
                if (
                    abs(kcal - target) > (15, 50)[band]
                    or p < (14000, 13300)[band]
                    or f < (8000, 7040)[band]
                ):
                    continue
                score = (
                    max(0, 14000 - p),
                    max(0, 8000 - f),
                    abs(kcal - target),
                    abs(2 - a) + abs(2 - b),
                    -a if refeed else 0,
                    -b if feast else 0,
                    (a, b),
                )
                if kcal not in best or score < best[kcal]:
                    best[kcal] = score
            assert {e: choice.score for e, choice in table.items()} == best


def test_fixed_menu_endpoints_and_floor_interaction():
    c = read("catalog.json")
    row = read("example_week.json")["menu"][0]
    stats = SearchStats()
    for target, reason in [(1256, "MIN_ENERGY 1307 kcal"), (2391, "MAX_ENERGY 2340 kcal")]:
        assert day_options(c, row, target, 0, 0, False, False, stats=stats)[1] == reason
    assert stats.bounds_rejected == 2 and stats.combinations == 0
    for target in (1257, 2390):
        assert day_options(c, row, target, 0, 0, False, False)[1] is None
    reason = day_options(c, row, 1307, 150000, 25000, False, False)[1]
    assert reason.startswith("MIN_ENERGY_WITH_FLOORS")
    assert day_options(c, row, 1800, 0, 90000, False, False)[1].startswith("FIBER_MAX")


def test_weekly_reachability_boundary():
    assert week_status([(set(), {25})] * 7, 7000) == "approximate"
    assert week_status([(set(), {25})] * 7, 6999) == "infeasible"
    assert week_status([(set(), {-25})] * 7, 7000) == "approximate"
    assert week_status([(set(), {-25})] * 7, 6999) == "infeasible"
    assert week_status([(set(), {30})] * 6 + [(set(), {-40, 30})], 7000) == "approximate"


@pytest.mark.parametrize(
    "defect", ["nutrition", "quantity", "budget", "flag", "bag", "purchase", "false_failure"]
)
def test_audit_detects_corrupted_results(defect):
    c = read("catalog.json")
    week = next(w for key, _, i, w in cases() if key == "P021" and i == 1)
    result = solve(c, week)
    assert result["status"] == "optimal"
    plan = result["plans"]["A"]
    if defect == "nutrition":
        object.__setattr__(plan["days"][0], "protein", plan["days"][0].protein + 1)
    if defect == "quantity":
        choice = plan["days"][0]
        object.__setattr__(choice, "quantities", choice.quantities[1:])
    if defect == "budget":
        plan["targets"][0] += 1
    if defect == "flag":
        plan["warnings"].append({"member": "invalid"})
    if defect == "bag":
        result["bags"][0].portions["A"] += Q(1, 2)
    if defect == "purchase":
        result["groceries"]["chicken"]["buy"] += 1
    if defect == "false_failure":
        plan.update(status="infeasible", day=0, reason="NO_COMPATIBLE_PORTIONS")
        result.update(status="infeasible", bags=[], groceries={})
    with pytest.raises(AssertionError):
        Auditor(c).verify(week, result)


def test_whole_library_bounds():
    ranges = meal_ranges(Auditor(read("catalog.json")))
    assert len(ranges) == 15 * 12 * 21
    assert min(lo for lo, _ in ranges.values()) == 1102
    assert max(hi for _, hi in ranges.values()) == 3229
    assert candidate_menus(ranges, (1051, 0)) == ([], "below_library_min")
    assert candidate_menus(ranges, (0, 3280)) == ([], "above_library_max")
    assert candidate_menus(ranges, (1052, 3279)) == ([], "shared_range")
    assert candidate_menus(ranges, (1052, 0))[0]
    assert candidate_menus(ranges, (0, 3279))[0]
    assert candidate_menus(ranges, (0, 0)) == ([], None)


def test_unequal_feast_day_shared_swap():
    # The smallest Saturday starts at 2,135 kcal. Swapping the first meal
    # changes its range while preserving dinner and both original schedules.
    c = read("catalog.json")
    week = next(w for key, _, i, w in cases() if key == "P022" and i == 1)
    before = solve(c, week)
    assert before["plans"]["A"]["reason"] == "MIN_ENERGY 2135 kcal"
    week["menu"][6][0] = "orange_chia"
    after = solve(c, week)
    assert after["status"] == "optimal"
    for name, target, total in [("A", 1848, 1850), ("B", 2924, 2920)]:
        p = after["plans"][name]
        assert before["plans"][name]["targets"] == p["targets"]
        assert p["targets"][6] == target and p["days"][6].kcal == total
        assert p["menu"][6][2] == "steak" and not p["warnings"]
    Auditor(c).verify(week, after)


def test_full_matrix(tmp_path):
    rows, members, _, coverage = matrix()
    assert len(rows) == 450 and len(members) == 540
    assert len({(r["case"], r["menu"]) for r in rows}) == 450
    # These controls are fixed independently of the CSV writer.
    lookup = {(r["case"], r["menu"]): r for r in rows}
    assert lookup["P021", 1]["status"] == "optimal"
    assert lookup["P021", 2]["status"] == "approximate"
    assert lookup["P001", 1]["status"] == "infeasible"
    extremes = {r["adult"]: r for r in members if r["case"] == "P001" and r["menu"] == 1}
    assert extremes["A"]["first_block"] == "MIN_ENERGY"
    assert extremes["B"]["first_block"] == "MAX_ENERGY"
    for prefix in ("S", "P"):
        assert {r["status"] for r in rows if r["case"].startswith(prefix)} == {
            "optimal",
            "approximate",
            "infeasible",
        }
    assert len(coverage) == 150
    assert not any(r["status"] == "unresolved" for r in coverage)
    for filename, records in (("weeks.csv", rows), ("members.csv", members), ("coverage.csv", coverage)):
        write_csv(tmp_path / filename, records)
        assert (tmp_path / filename).read_text() == (OUT / filename).read_text()
