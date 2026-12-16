"""Hand checks for milestone 1B. No real member data."""

from copy import deepcopy
from fractions import Fraction as Q

import pytest
from energy import Energy, calendar, estimate, nutrient_floors, review
from meal_engine import allocate, preview_targets, read, solve


@pytest.fixture
def week():
    return read("personalized_week.json")


def test_resolved_loss_crosses_weight_threshold_only_after_rounding():
    energy = Energy("manual_average", Q(2451), 11907, equation="male", weight_lb=Q(150))
    days = calendar({"week_start": "2026-06-14"})
    assert not review("A", energy, days, None, [1701] * 7, stage="target")
    warnings = review("A", energy, days, None, [1700] * 7, stage="resolved")
    assert [w["code"] for w in warnings] == ["HIGH_IMPLIED_LOSS"]
    assert warnings[0]["value"] == Q(751, 500)


def test_personal_week(week):
    before = deepcopy(week)
    previews = preview_targets(week)
    a, b = previews["A"], previews["B"]
    assert a["energy"].bmr == 1784
    assert a["energy"].tdee == 2453
    assert a["energy"].budget == 11900
    assert a["targets"] == [1800, 0, 2249, 1800, 1799, 1799, 2453]
    # 204 lb = 92.53284348 kg, 72 in = 182.88 cm.
    assert b["energy"].bmr == Q("1873.3284348")
    assert b["energy"].tdee == Q("2903.65907394")
    assert b["energy"].budget == 15426
    assert b["energy"].average == Q(15426, 7)
    assert b["targets"] == [2004, 2004, 2504, 2004, 2004, 2003, 2903]
    assert b["floors"] == [126000, 25000]
    run = solve(read("catalog.json"), week)
    assert run["status"] == "optimal"
    for name, plan in run["plans"].items():
        assert not plan["warnings"]
        assert [day.kcal for day in plan["days"]] == previews[name]["targets"]
    assert week == before


def test_mode_switch_units_and_rounding(week):
    a, b = week["members"].values()
    assert estimate(dict(b, average=-1000)) == estimate(b)
    assert estimate(dict(a, loss_lb_per_week=None)) == estimate(a)
    assert estimate(dict(a, goal_mode="loss_rate", loss_lb_per_week=0)).budget == 17171
    assert estimate(dict(a, average=Q(23801, 14))).budget == 11901
    assert estimate(dict(a, average=Q(23801, 14) - Q(1, 100000))).budget == 11900
    assert estimate(
        dict(
            b,
            biometrics={
                "equation": "male",
                "age": 40,
                "activity": 1.55,
                "weight_kg": "92.53284348",
                "height_cm": "182.88",
            },
        )
    ) == estimate(b)
    assert nutrient_floors({"protein": {"goal_weight_lb": 117, "grams_per_lb": "0.7335"}}) == [
        85820,
        25000,
    ]


@pytest.mark.parametrize("factor", ["1.2", "1.375", "1.55", "1.725"])
def test_activity_factors_and_schedules(week, factor):
    p = week["members"]["B"]
    p["biometrics"]["activity"] = factor
    e = estimate(p)
    assert e.tdee == Q("1873.3284348") * Q(factor)
    for refeed in range(7):
        for fast in [None, *range(7)]:
            for feast in [None, *range(7)]:
                profile = dict(p, fast=fast, feast=feast, refeed=refeed)
                events = [i for i in [fast, feast, refeed] if i is not None]
                if len(events) != len(set(events)):
                    with pytest.raises(ValueError, match="distinct"):
                        allocate(profile)
                    continue
                targets = allocate(profile)
                assert sum(targets) == e.budget
                assert all((kcal == 0) == (day == fast) for day, kcal in enumerate(targets))
                if feast is not None:
                    assert targets[feast] <= e.tdee


def test_feast_last_on_equal_remainders():
    # Sunday feast and all five standard days have fractional part 12/29.
    # The three spare calories go to Tuesday (15/29), then Monday and Wednesday.
    p = {"tdee": 2500, "average": Q(12003, 7), "feast": 0, "feast_kcal": 2000 + Q(12, 29)}
    assert allocate(p) == [2000, 1601, 2001, 1601, 1600, 1600, 1600]
    assert allocate(dict(p, feast=None, feast_kcal="ignored")) == allocate(dict(p, feast=None))
    with pytest.raises(ValueError):
        allocate(dict(p, average=200))
    with pytest.raises(ValueError):
        allocate(dict(p, feast_kcal=0))
    with pytest.raises(ValueError):
        allocate(dict(p, average=1, feast_kcal="0.1", tdee="0.1"))


@pytest.mark.parametrize(
    "key,value",
    [
        ("age", 17),
        ("age", None),
        ("age", True),
        ("equation", "unknown"),
        ("activity", 1.4),
        ("activity", float("nan")),
        ("weight_lb", 0),
        ("weight_kg", 90),
        ("height_cm", 180),
        ("height_in", -1),
        ("weight_lb", float("inf")),
        ("age", 999),
    ],
)
def test_invalid_biometrics_stop_entire_household_before_search(week, key, value):
    week["members"]["B"]["biometrics"][key] = value
    with pytest.raises(ValueError, match="B /"):
        solve(read("catalog.json"), week, options_for_day=lambda *a: pytest.fail("premature search"))


@pytest.mark.parametrize(
    "changes",
    [
        {"goal_mode": "both"},
        {"loss_lb_per_week": -1},
        {"loss_lb_per_week": 100},
        {"loss_lb_per_week": None},
        {"goal_mode": "manual_average", "average": 0},
        {"goal_mode": "manual_average", "average": "0.001"},
        {"tdee": 2500},
        {"protein": {"goal_weight_lb": 180}},
        {"protein": {"goal_weight_lb": 0, "grams_per_lb": 1}},
        {"protein": -1},
        {"fiber": False},
        {"fast": 6},
        {"feast_kcal": "2903.66"},
    ],
)
def test_invalid_targets(week, changes):
    week["members"]["B"].update(changes)
    with pytest.raises(ValueError, match="B /"):
        preview_targets(week)


def test_required_inputs_and_sunday(week):
    for field in ("biometrics", "goal_mode", "loss_lb_per_week"):
        p = deepcopy(week["members"]["B"])
        del p[field]
        with pytest.raises(ValueError):
            estimate(p)
    for field in ("equation", "activity", "age", "weight_kg", "height_cm"):
        p = deepcopy(week["members"]["A"])
        del p["biometrics"][field]
        with pytest.raises(ValueError):
            estimate(p)
    for start in ["2026-12-14", "2026-02-30", None, "20261213"]:
        with pytest.raises(ValueError, match="Sunday"):
            preview_targets(dict(week, week_start=start))
    del week["week_start"]
    with pytest.raises(ValueError, match="Sunday"):
        preview_targets(week)


@pytest.mark.parametrize(
    "fast,expected",
    [(1, [1213, 0, 1516, 1213, 1212, 1212, 2010]), (None, [1019, 1019, 1273, 1019, 1018, 1018, 2010])],
)
def test_low_budget_regression_retains_warnings_even_on_failure(week, fast, expected):
    a = week["members"]["A"]
    a["biometrics"].update(weight_kg="86.1", height_cm=176, age=40)
    a.update(fast=fast, average=Q(8376, 7))
    plan = preview_targets(week)["A"]
    assert plan["energy"].tdee == 2200
    assert plan["targets"] == expected
    flags = plan["warnings"]
    assert all(f["member"] == "A" and f["stage"] == "target" for f in flags)
    assert flags[0]["code"] == "LOW_AVERAGE" and flags[0]["value"] == Q(8376, 7)
    assert flags[0]["threshold"] == 1200 and len(flags[0]["dates"]) == 7
    assert [f["dates"] for f in flags if f["code"] == "FAST_WITH_LOW_AVERAGE"] == (
        [("2026-12-14",)] if fast is not None else []
    )
    assert len([f for f in flags if f["code"] == "LOW_EATING_DAY"]) == (0 if fast is not None else 5)
    assert any(f["code"] == "HIGH_IMPLIED_LOSS" for f in flags)
    result = solve(read("catalog.json"), week)
    assert result["plans"]["A"]["status"] == "infeasible"
    assert result["plans"]["A"]["warnings"] == flags


def test_threshold_equalities_and_resolved_average(week):
    dates = calendar(week)
    # At the male threshold and exactly 1% implied loss, neither warning fires.
    e = Energy("loss_rate", Q(2500), 10500, equation="male", weight_lb=Q(200))
    assert review("B", e, dates, None, [1500] * 7, stage="target") == []
    flags = review("B", e, dates, None, [1499] + [1500] * 6, stage="resolved")
    # The resolved week crosses the weight threshold by one calorie.
    assert [f["code"] for f in flags] == ["LOW_AVERAGE", "LOW_EATING_DAY", "HIGH_IMPLIED_LOSS"]
    assert flags[2]["value"] == Q(7001, 3500)
    assert flags[1]["dates"] == ("2026-12-13",) and flags[1]["threshold"] == 1500
    assert flags[0]["value"] == Q(10499, 7)
    f = Energy("loss_rate", Q(2500), 10499, equation="male", weight_lb=Q(200))
    assert (
        review("B", f, dates, None, [1499] + [1500] * 6, stage="target")[-1]["code"]
        == "HIGH_IMPLIED_LOSS"
    )


def test_optimal_portions_do_not_clear_flags(week):
    # Every ordinary day is one kcal below its target. The reference planner must
    # flag only the resolved shortfall and preserve the target implied loss warning.
    del week["members"]["B"]
    week["members"]["A"].update(average=Q(8700, 7), fast=None, feast=None, protein=0, fiber=0)
    week["menu"] = [["refeed" if i == 2 else "main", "snack", "dinner"] for i in range(7)]
    c = {"ingredients": {}, "meals": {}}
    for key, slot, kcal in [("main", 0, 1197), ("refeed", 0, 1498), ("snack", 1, 1), ("dinner", 2, 1)]:
        c["ingredients"][key] = {
            "kcal": kcal,
            "protein": 0,
            "fiber": 0,
            "unit": "g",
            "gPerUnit": 1,
            "state": "raw",
            "tags": [],
        }
        c["meals"][key] = {"slot": slot, "lines": {key: 100}}
    plan = solve(c, week)["plans"]["A"]
    assert plan["status"] == "optimal"
    assert plan["warnings"][0]["code"] == "HIGH_IMPLIED_LOSS"
    assert plan["warnings"][0]["stage"] == "target"
    assert [(f["stage"], f["code"], f["value"]) for f in plan["warnings"][1:]] == [
        ("resolved", "LOW_EATING_DAY", 1199)
    ] * 6
