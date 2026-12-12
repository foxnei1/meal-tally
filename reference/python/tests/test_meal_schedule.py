"""A daily time window never consumes a weekly event or changes energy targets."""

from copy import deepcopy

import pytest
from meal_engine import preview_targets, read, solve


@pytest.fixture
def week():
    return read("example_week.json")


def test_daily_window_includes_feast_and_refeed(week):
    previews = preview_targets(week)
    times = ("12:00", "15:00", "17:30")
    for name, plan in previews.items():
        s = plan["schedule"]
        assert s["daily_18_6"] and s["window"] == ("12:00", "18:00")
        assert len(s["meal_times"]) == 7
        assert s["meal_times"][2] == s["meal_times"][6] == times
        assert s["meal_times"][1] == (() if name == "A" else times)
    assert previews["A"]["schedule"]["fast_interval"] == {
        "window_close": "2026-06-14T18:00-05:00",
        "next_meal": "2026-06-16T12:00-05:00",
        "minutes": 2520,
    }
    assert previews["B"]["schedule"]["fast_interval"] is None


@pytest.mark.parametrize("fast", [None, *range(7)])
@pytest.mark.parametrize("enabled", [False, True])
def test_independent_weekly_switches(week, fast, enabled):
    b = preview_targets(week)["B"]
    a = week["members"]["A"]
    a.update(fast=fast, feast=3 if fast == 6 else 6, refeed=4 if fast == 2 else 2)
    before = preview_targets(week)["A"]
    a.update(daily_18_6=enabled, window_start="10:30")
    original = deepcopy(week)
    plans = preview_targets(week)
    assert week == original and plans["B"] == b
    assert plans["A"]["targets"] == before["targets"]
    s = plans["A"]["schedule"]
    assert s["window"] == (("10:30", "16:30") if enabled else None)
    for i, times in enumerate(s["meal_times"]):
        if i == fast:
            assert times == ()
        elif enabled:
            assert times == ("10:30", "13:30", "16:00")
        else:
            assert len(times) == 3
    assert (s["fast_interval"] is not None) == (enabled and fast is not None)


def test_time_changes_only_split_bags_for_different_dinners(week):
    c = read("catalog.json")
    base = solve(c, week)
    a = week["members"]["A"]
    a["window_start"] = "11:00"
    moved = solve(c, week)
    for name, plan in moved["plans"].items():
        assert plan["days"] == base["plans"][name]["days"]
    assert len(base["bags"]) == 7 and len(moved["bags"]) == 13
    a["daily_18_6"] = False
    assert len(solve(c, week)["bags"]) == 7
    assert a["window_start"] == "11:00"


def test_disabled_window_and_legacy_profiles(week):
    a = week["members"]["A"]
    a.update(daily_18_6=False, window_start="unused", first_meal_time="06:00", dinner_time="20:00")
    s = preview_targets(week)["A"]["schedule"]
    assert s["meal_times"][2] == ("06:00", "15:00", "20:00")
    assert s["window"] is None and s["fast_interval"] is None
    del a["daily_18_6"]
    assert preview_targets(week)["A"]["schedule"] == s


@pytest.mark.parametrize(
    "change",
    [
        {"daily_18_6": "false"},
        {"window_start": "18:01"},
        {"window_start": "14:60"},
        {"first_meal_time": "06:00"},
        {"dinner_time": "18:01"},
        {"snack_time": "12:00"},
        {"snack_time": "17:45"},
        {"dinner_time": "24:00"},
    ],
)
def test_invalid_clock_or_outside_window_blocks_before_search(week, change):
    week["members"]["B"].update(change)
    with pytest.raises(ValueError, match="B /"):
        solve(read("catalog.json"), week, options_for_day=lambda *a: pytest.fail("premature search"))


@pytest.mark.parametrize("start,hours", [("2026-03-08", 41), ("2026-11-01", 43)])
def test_elapsed_gap_across_clock_change_and_week_boundary(week, start, hours):
    week["week_start"] = start
    week["members"]["A"]["fast"] = 0
    gap = preview_targets(week)["A"]["schedule"]["fast_interval"]
    assert gap["minutes"] == 60 * hours


def test_saturday_fast_and_delayed_first_meal(week):
    week["members"]["A"].update(fast=6, feast=None, first_meal_time="12:30", dinner_time="18:00")
    gap = preview_targets(week)["A"]["schedule"]["fast_interval"]
    assert gap["next_meal"] == "2026-06-21T12:30-05:00"
    assert gap["minutes"] == 2550


@pytest.mark.parametrize("start,time", [("2026-03-08", "02:30"), ("2026-11-01", "01:30")])
def test_missing_or_repeated_local_time(week, start, time):
    week["week_start"] = start
    week["members"]["B"]["window_start"] = time
    with pytest.raises(ValueError, match="Choose another time"):
        preview_targets(week)


def test_invalid_time_zone(week):
    week["time_zone"] = "invalid/zone"
    with pytest.raises(ValueError, match="time_zone"):
        preview_targets(week)
