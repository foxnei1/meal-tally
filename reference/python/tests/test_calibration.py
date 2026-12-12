"""Independent §4.7 checks on one adult's local calendar dates."""

from copy import deepcopy
from datetime import date, timedelta
from fractions import Fraction as Q

import pytest
from calibration import calibrate, confirm

DAYS = [(date(2026, 2, 22) + timedelta(days=i)).isoformat() for i in range(29)]


def history(*weights):
    end = 7 * (len(weights) - 1)
    return {
        "first_weigh_in": DAYS[0],
        "latest_weigh_in": DAYS[end],
        "weights_lb": dict(zip(DAYS[::7], weights)),
        "intake": {d: {"status": "adjusted", "kcal": 2000} for d in DAYS[:end]},
        "goals_lb_per_week": {d: 1 for d in DAYS[:end:7]},
    }


@pytest.mark.parametrize(
    "weights,estimate,review",
    [
        ((180, 179, 178, 177), 2500, None),
        ((180, 180, 180, 180), 2000, "slower"),
        ((180, 181, 182, 183), 1500, "slower"),
        ((180, 178, 176, 174), 3000, "faster"),
        ((180, 178, "176.5", 174), 3000, None),  # Exactly 0.5 misses the strict threshold.
        ((180, 178, 179, 174), 3000, None),
        ((180, 180, "179.5", 180), 2000, None),
    ],
)
def test_three_individual_intervals_across_dst(weights, estimate, review):
    data = history(*weights)
    before = deepcopy(data)
    result = calibrate(**data)
    assert result["window"]["confirmed_kcal"] == 42000
    assert result["window"]["estimated_kcal_per_day"] == estimate
    assert result["review"] == review and data == before


@pytest.mark.parametrize("goal", [None, "0.75"])
def test_changed_or_missing_goal_suppresses_review(goal):
    data = history(180, 178, 176, 174)
    data["goals_lb_per_week"][DAYS[7]] = goal
    result = calibrate(**data)
    assert result["review"] is None
    assert result["window"]["estimated_kcal_per_day"] == 3000


def test_confirmed_zero_and_edited_menu():
    data = history(180, 179, 178, 177)
    log = data["intake"]
    del log[DAYS[1]]
    assert calibrate(**data)["missing_intake"] == [DAYS[1]]
    log[DAYS[1]] = confirm(DAYS[1], "untracked")
    assert calibrate(**data)["window"] is None
    week = {"revision": "r1", "kcal": {DAYS[1]: 0, DAYS[2]: 2200}}
    for i in (1, 2):
        log[DAYS[i]] = confirm(DAYS[i], "as_planned", published=week)
    log[DAYS[3]] = confirm(DAYS[3], "adjusted", kcal=2400)
    log[DAYS[4]] = confirm(DAYS[4], "replaced", kcal=2300)
    week["revision"] = "r2"
    week["kcal"].update({DAYS[1]: 1800, DAYS[2]: 1900})
    assert log[DAYS[1]] == {"status": "as_planned", "revision": "r1", "kcal": 0}
    window = calibrate(**data)["window"]
    assert window["confirmed_kcal"] == 40900
    assert window["estimated_kcal_per_day"] == Q(51400, 21)


def test_partial_week_only_reports_outstanding_dates():
    data = history(180, 179, 178)
    for day in DAYS[14:19]:
        data["intake"][day] = confirm(day, "adjusted", kcal=2000)
    result = calibrate(**data)
    assert result["window"] is None
    assert result["missing_weights"] == [DAYS[21]]
    assert result["missing_intake"] == DAYS[19:21]


def test_latest_complete_window_and_excluding_first_week():
    short = history(185, 180, 178, 176)
    assert calibrate(**short, exclude_first_week=True)["missing_weights"] == [DAYS[28]]
    data = history(185, 180, 178, 176, 174)
    excluded = calibrate(**data, exclude_first_week=True)
    assert excluded == calibrate(**data)
    assert excluded["window"]["start"] == DAYS[7]
    assert excluded["window"]["end"] == DAYS[28]
    assert excluded["window"]["estimated_kcal_per_day"] == 3000
    assert excluded["review"] == "faster"
    del data["weights_lb"][DAYS[28]]
    previous = calibrate(**data)
    assert previous["window"]["end"] == DAYS[21]
    assert previous["missing_weights"] == [DAYS[28]]
    assert previous["review"] is None
    assert calibrate(**data, exclude_first_week=True)["window"] is None
    del data["weights_lb"][DAYS[14]]
    assert calibrate(**data)["missing_weights"] == [DAYS[14], DAYS[28]]
    assert calibrate(**data)["window"] is None


@pytest.mark.parametrize(
    "status,kcal",
    [
        ("as_planned", None),
        ("untracked", 0),
        ("adjusted", -1),
        ("adjusted", False),
        ("replaced", None),
        ("replaced", 1500.5),
        ("unknown", 0),
    ],
)
def test_invalid_confirmation(status, kcal):
    with pytest.raises(ValueError):
        confirm(DAYS[0], status, kcal=kcal)


def test_missing_or_invalid_measurements_are_never_interpolated():
    data = history(180, 179, 178, 177)
    day = DAYS[7]
    data["weights_lb"][day] = 0
    with pytest.raises(ValueError):
        calibrate(**data)
    del data["weights_lb"][day]
    assert calibrate(**data)["missing_weights"] == [day]
    with pytest.raises(ValueError):
        calibrate(**dict(data, latest_weigh_in=DAYS[22]))
