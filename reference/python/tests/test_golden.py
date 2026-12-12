"""Contract checks and hand-derived anchors. Never update these from generated values."""

import hashlib
import json
from collections import Counter
from fractions import Fraction as Q

import pytest
from golden import FIXTURES, differences, encode, generate
from meal_engine import ROOT, read, solve


def expected(case):
    return json.loads((FIXTURES / f"{case}.json").read_bytes())["expected"]


def test_clean_regeneration():
    issues = list(differences(FIXTURES, generate()))
    assert not issues, "\n".join(issues)
    manifest = json.loads((FIXTURES / "manifest.json").read_bytes())
    assert manifest["format_version"] == 1
    assert Counter(manifest["cases"].values()) == {"solve": 23, "preview": 8, "calibrate": 8}
    seed = (FIXTURES / manifest["catalog"]["path"]).resolve()
    assert seed == ROOT / "catalog.json"
    digest = hashlib.sha256(seed.read_text(encoding="utf-8").encode()).hexdigest()
    assert manifest["catalog"] == {"version": "m1a.1", "path": "../../catalog.json", "sha256_lf": digest}


def test_check_detects_missing_extra_and_changed_without_writing(tmp_path):
    files = {"a.json": b"1\n", "b.json": b"2\n"}
    (tmp_path / "a.json").write_bytes(b"1\r\n")
    (tmp_path / "extra.json").write_bytes(b"3\n")
    issues = list(differences(tmp_path, files))
    assert [s.splitlines()[0] for s in issues] == [
        "Unexpected fixture extra.json",
        "Stale fixture a.json",
        "Missing fixture b.json",
    ]
    assert (tmp_path / "a.json").read_bytes() == b"1\r\n"
    assert not (tmp_path / "b.json").exists()


def test_wire_numbers():
    assert json.loads(encode([Q(2, 4), Q(-2, 3), Q(6, 3)])) == ["1/2", "-2/3", 2]
    for unsafe in (0.1, float("nan"), 2**53, -(2**53)):
        with pytest.raises(ValueError):
            encode({"amount": unsafe})


@pytest.mark.parametrize(
    "key,count,raw,buy",
    [
        ("worked_shared", 7, 99, 100),
        ("worked_individual", 13, 102, 104),
        ("partner_fast", 7, 99, 100),
    ],
)
def test_worked_week(key, count, raw, buy):
    result = expected(key)
    assert result["status"] == "optimal"
    assert len(result["bags"]) == count
    assert sum(Q(b["raw"]) for b in result["bags"]) == raw
    assert result["groceries"]["meat"]["buy"] == buy
    assert sum(sum(map(Q, b["portions"].values())) for b in result["bags"]) == 79
    assert [bag["portions"] for bag in result["bags"] if bag["day"] == 1] == [{"B": 7}]
    a, b = result["plans"]["A"], result["plans"]["B"]
    assert a["targets"] == [1800, 0, 2250, 1800, 1800, 1800, 2450]
    assert b["targets"] == [2000, 2000, 2500, 2000, 2000, 2000, 2900]
    assert a["schedule"]["fast_interval"]["minutes"] == 2520
    assert not a["days"][1]["meals"]
    assert [d["meals"][1]["quantities"]["carb"] for d in b["days"]] == [7, 7, 8, 7, 7, 7, 12]


def test_reviews_and_impossible_weeks():
    review = expected("cap_review")
    assert review["status"] == "approximate"
    sun = review["plans"]["A"]["days"][0]
    assert (sun["delta_kcal"], sun["protein_mg"], sun["delta_protein_mg"]) == (-25, 106000, -4000)
    assert expected("cap_impossible")["plans"]["A"]["reason"] == {
        "code": "PROTEIN_MAX",
        "bound_mg": 102000,
        "day": 0,
    }
    boundary = expected("weekly_limit")["plans"]["A"]
    assert boundary["status"] == "approximate"
    assert boundary["delta_kcal"] == 174
    assert all((d["protein_mg"], d["fiber_mg"]) == (95000, 22000) for d in boundary["days"])
    assert expected("weekly_drift")["plans"]["A"]["reason"] == {"code": "WEEKLY_DRIFT", "day": None}
    stress = expected("stress_p001_1")["plans"]
    assert stress["A"]["reason"] == {"code": "MIN_ENERGY", "bound_kcal": 1307, "day": 0}
    assert stress["B"]["reason"] == {"code": "MAX_ENERGY", "bound_kcal": 2340, "day": 0}
    partner = expected("stress_p021_2")["plans"]["B"]
    assert partner["status"] == "approximate"
    assert partner["days"][0]["delta_kcal"] == 50
    assert partner["days"][0]["delta_protein_mg"] == -787


def test_menus_sharing_and_timing():
    for i, kcal, items in [(1, 15400, 30), (2, 15399, 42), (3, 15401, 39)]:
        result = expected(f"menu_{i}")
        assert result["status"] == "optimal" and len(result["groceries"]) == items
        assert result["plans"]["B"]["weekly_kcal"] == kcal
    base = expected("menu_1")
    assert base["groceries"]["chicken"]["buy"] == 52
    assert base["groceries"]["chicken"]["required"] == "101/2"
    assert base["bags"][1]["portions"] == {"B": "15/2"}
    assert [bag["day"] for bag in base["bags"] if bag["fish_warning"]] == [3]
    swap = expected("swap_household")
    assert swap["groceries"]["chicken"]["buy"] == 68 and "salmon" not in swap["groceries"]
    private = expected("swap_independent")
    assert private["plans"]["A"] == base["plans"]["A"]
    assert private["plans"]["B"] == swap["plans"]["B"]
    assert len(private["bags"]) == 13
    shared = expected("swap_dinner_only")
    assert len(shared["bags"]) == 7
    assert [m["recipe"] for m in shared["plans"]["B"]["days"][3]["meals"]] == [
        "berry",
        "raspberry",
        "salmon",
    ]
    late = expected("late_dinner")
    assert len(late["bags"]) == 13 and not late["plans"]["B"]["schedule"]["daily_18_6"]
    for name in ("A", "B"):
        assert base["plans"][name]["days"] == late["plans"][name]["days"]
    bulk = expected("thirds_bulk")["groceries"]
    assert bulk["meat"]["required"] == bulk["meat"]["buy"] == 79
    assert bulk["carb"]["required"] == "85/3"


def test_dates_budgets_and_warnings():
    people = expected("personalized")["plans"]
    assert people["A"]["energy"]["tdee"] == 2453
    assert Q(people["B"]["energy"]["tdee"]) == Q("2903.65907394")
    assert people["B"]["weekly_kcal"] == 15426
    low = expected("low_average")["plans"]
    assert low["A"]["targets"] == [1213, 0, 1516, 1213, 1212, 1212, 2010]
    assert low["B"]["targets"] == [1019, 1019, 1273, 1019, 1018, 1018, 2010]
    for name, plan in low.items():
        codes = [w["code"] for w in plan["warnings"]]
        assert "LOW_AVERAGE" in codes and ("FAST_WITH_LOW_AVERAGE" in codes) == (name == "A")
    warnings = expected("resolved_warnings")["plans"]["A"]["warnings"]
    assert [(w["stage"], w["code"]) for w in warnings] == [
        ("target", "HIGH_IMPLIED_LOSS"),
        *[("resolved", "LOW_EATING_DAY")] * 6,
    ]
    for key, hours in [("spring_gap", 41), ("fall_gap", 43)]:
        plans = expected(key)["plans"]
        assert plans["A"]["schedule"]["fast_interval"]["minutes"] == hours * 60
        assert plans["B"]["schedule"]["fast_interval"]["minutes"] == 2550
    assert expected("tied_remainders")["plans"]["A"]["targets"] == [
        2000,
        1601,
        2001,
        1601,
        1600,
        1600,
        1600,
    ]


@pytest.mark.parametrize(
    "key,code",
    [
        ("day_collision", "DAY_COLLISION"),
        ("feast_over_cap", "INVALID_FEAST"),
        ("negative_budget", "NONPOSITIVE_BUDGET"),
        ("outside_window", "OUTSIDE_WINDOW"),
    ],
)
def test_invalid_household_input(key, code):
    assert expected(key) == {"status": "invalid", "reason": {"member": "B", "code": code}}


@pytest.mark.parametrize(
    "key,reason",
    [
        ("fish_conflict", {"day": 3, "slot": 2, "code": "EXCLUSION_CONFLICT", "ingredient": "salmon"}),
        ("unknown_tags", {"day": 0, "slot": 1, "code": "EXCLUSION_CONFLICT", "ingredient": "carb"}),
        ("missing_snack", {"day": 0, "slot": 1, "code": "MISSING_SLOT"}),
    ],
)
def test_unpublishable_keeps_partner_preview(key, reason):
    result = expected(key)
    assert result["status"] == "infeasible"
    assert result["plans"]["A"]["status"] == "optimal"
    assert result["plans"]["B"]["reason"] == reason
    assert not result["bags"] and not result["groceries"]


def test_interruption_never_becomes_infeasibility():
    empty = {"status": "search_incomplete", "plans": {}, "bags": [], "groceries": {}}
    assert expected("interrupted") == empty

    def interrupt(*args):
        raise InterruptedError

    assert solve(read("catalog.json"), read("example_week.json"), options_for_day=interrupt) == empty


def test_calibration_windows():
    for key, value in [
        ("loss", 2500),
        ("gain", 1500),
        ("steady", 2000),
        ("skip_first", 3000),
        ("confirmed_fast", "52300/21"),
    ]:
        assert expected(f"trend_{key}")["window"]["estimated_kcal_per_day"] == value
    assert expected("trend_missing_fast")["missing_intake"] == ["2026-06-15"]
    assert expected("trend_missing_fast")["window"] is None
    assert expected("trend_short")["missing_weights"] == ["2026-07-05"]
    prior = expected("trend_previous")
    assert prior["window"]["end"] == "2026-07-05" and prior["review"] is None
    assert prior["missing_intake"] == ["2026-07-11"]
