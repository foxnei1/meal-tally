"""Fictional inputs for the portable examples. Keep the assertions in the tests."""

from copy import deepcopy
from datetime import date, timedelta

from meal_engine import read
from meal_library import examples
from stress_cases import cases as stress_cases


def synthetic():
    """Section 4.9. Synthetic values are isolated from the actual food catalog."""

    def item(kcal, protein=0, fiber=0, **attrs):
        return {
            "gPerUnit": 100,
            "kcal": kcal,
            "protein": protein,
            "fiber": fiber,
            "state": "cooked",
            "unit": "step",
            "tags": [],
            **attrs,
        }

    ingredients = {
        "std": item(1300, 70, 25),
        "refeed": item(1750, 70, 25),
        "feast": item(1950, 70, 25),
        "carb": item(50),
        "meat": item(50, 8, unit="oz", pack=4, **{"yield": "0.8"}),
    }
    meals = {k: {"slot": 0, "lines": {k: 1}} for k in ("std", "refeed", "feast")}
    meals["snack"] = {
        "slot": 1,
        "lines": {"carb": {"role": "carb_lever", "min": 0, "max": 12, "base": 0, "step": 1}},
    }
    meals["plate"] = {
        "slot": 2,
        "lines": {"meat": {"role": "protein_lever", "min": 4, "max": 8, "base": 5, "step": "0.5"}},
    }
    week = read("example_week.json")
    week["menu"] = [
        [key, "snack", "plate"] for key in ("std", "std", "refeed", "std", "std", "std", "feast")
    ]
    return {"ingredients": ingredients, "meals": meals}, week


def worked_cases():
    for key, change in (
        ("worked_shared", {}),
        ("worked_individual", {"bagging": "individual"}),
        ("partner_fast", {"lead": "B"}),
    ):
        catalog, week = synthetic()
        yield key, {"catalog": catalog, "week": {**week, **change}}

    for key, cap in [("cap_review", "4.5"), ("cap_impossible", 4)]:
        catalog, week = synthetic()
        del week["members"]["B"]
        limited = deepcopy(catalog["meals"]["plate"])
        limited["lines"]["meat"].update(base=cap, max=cap)
        catalog["meals"]["limited"] = limited
        week["menu"][0][2] = "limited"
        yield key, {"catalog": catalog, "week": week}

    catalog, week = synthetic()
    meat = catalog["ingredients"]["meat"]
    meat["yield"] = 1
    del meat["pack"]
    catalog["ingredients"]["carb"]["kcal"] = 150
    catalog["meals"]["snack"]["lines"]["carb"].update(max=4, step="1/3")
    yield "thirds_bulk", {"catalog": catalog, "week": week}

    # Fixed days isolate the weekly tolerance from the daily and nutrient limits.
    for key, tue in [("weekly_limit", 974), ("weekly_drift", 975)]:
        catalog, week = synthetic()
        del week["members"]["B"]
        week["members"]["A"].update(average="6960/7", protein=100, fast=None, feast=None)
        for food, kcal in [("std", 735), ("refeed", tue)]:
            catalog["ingredients"][food].update(kcal=kcal, protein=63, fiber=22)
        catalog["meals"]["snack"]["lines"]["carb"] = 1
        catalog["meals"]["plate"]["lines"]["meat"] = 4
        week["menu"][6][0] = "std"
        yield key, {"catalog": catalog, "week": week}

    catalog, week = synthetic()
    del catalog["ingredients"]["carb"]["tags"]
    week["members"]["B"]["exclude"] = ["sesame"]
    yield "unknown_tags", {"catalog": catalog, "week": week}

    catalog, week = synthetic()
    week["members"]["B"].update(mode="dinner_only", menu=[["std"]])
    yield "missing_snack", {"catalog": catalog, "week": week}

    catalog, week = synthetic()
    yield (
        "interrupted",
        {"catalog": catalog, "week": week, "interrupt_before": {"member": "B", "day": 2}},
    )

    catalog, week = synthetic()
    week["members"] = {"A": read("personalized_week.json")["members"]["A"]}
    week["members"]["A"].update(average="8700/7", fast=None, feast=None, protein=0, fiber=0)
    week["menu"][6][0] = "std"
    catalog["ingredients"]["std"]["kcal"] = 949
    catalog["ingredients"]["refeed"]["kcal"] = 1250
    catalog["meals"]["snack"]["lines"]["carb"] = 1
    catalog["meals"]["plate"]["lines"]["meat"] = 4
    yield "resolved_warnings", {"catalog": catalog, "week": week}


def household_cases():
    for index, week in enumerate(examples(), 1):
        yield f"menu_{index}", {"week": week}
    yield "personalized", {"week": read("personalized_week.json")}
    for key, _, menu, week in stress_cases():
        if (key, menu) in {("P001", 1), ("P021", 2)}:
            yield f"stress_{key.lower()}_{menu}", {"week": week}

    for mode in ("household", "independent", "dinner_only"):
        week = read("example_week.json")
        partner = week["members"]["B"]
        if mode == "household":
            week["menu"][3][2] = "greek"
        else:
            partner.update(mode=mode, menu=deepcopy(week["menu"]))
            partner["menu"][3][2] = "greek"
            if mode == "dinner_only":
                partner["menu"][3][0] = "berry"
        yield f"swap_{mode}", {"week": week}

    week = read("example_week.json")
    week["members"]["B"]["exclude"] = ["fish"]
    yield "fish_conflict", {"week": week}

    week = read("example_week.json")
    week["members"]["B"].update(daily_18_6=False, dinner_time="20:00")
    yield "late_dinner", {"week": week}


def preview_cases():
    def preview():
        week = read("personalized_week.json")
        return {k: week[k] for k in ("time_zone", "week_start", "members")}

    week = preview()
    a = week["members"]["A"]
    a["biometrics"].update(weight_kg="86.1", height_cm=176, age=40)
    a["average"] = "8376/7"
    week["members"]["B"] = dict(a, fast=None)
    yield "low_average", week

    for key, start in [("spring_gap", "2026-03-08"), ("fall_gap", "2026-11-01")]:
        week = preview()
        week["week_start"] = start
        week["members"]["A"].update(fast=0, window_start="10:30")
        week["members"]["B"].update(fast=6, feast=None, first_meal_time="12:30", dinner_time="18:00")
        yield key, week

    week = preview()
    week["members"]["A"].update(fast=None, feast=0, average="12003/7", feast_kcal="58012/29")
    week["members"]["B"].update(fast=None, feast=None, daily_18_6=False)
    yield "tied_remainders", week

    for key, edits in [
        ("day_collision", {"fast": 6}),
        ("feast_over_cap", {"feast_kcal": "2903.66"}),
        ("negative_budget", {"loss_lb_per_week": 100}),
        ("outside_window", {"dinner_time": "18:01"}),
    ]:
        week = preview()
        week["members"]["B"].update(edits)
        yield key, week


def trend_cases():
    days = [(date(2026, 6, 14) + timedelta(days=i)).isoformat() for i in range(29)]

    def history(*weights):
        end = 7 * (len(weights) - 1)
        return {
            "first_weigh_in": days[0],
            "latest_weigh_in": days[end],
            "weights_lb": dict(zip(days[::7], weights)),
            "intake": {d: {"status": "as_planned", "revision": "r1", "kcal": 2000} for d in days[:end]},
            "goals_lb_per_week": {d: 1 for d in days[:end:7]},
        }

    yield "trend_loss", history(180, 179, 178, 177)
    yield "trend_gain", history(180, 181, 182, 183)
    yield "trend_steady", history(180, 180, 180, 180)
    yield "trend_short", history(180, 179, 178)
    data = history(180, 179, 178, 177)
    data["intake"][days[1]] = {"status": "untracked"}
    yield "trend_missing_fast", data
    data = history(180, 179, 178, 177)
    data["intake"][days[1]] = {"status": "as_planned", "revision": "r1", "kcal": 0}
    data["intake"][days[2]] = {"status": "adjusted", "kcal": 3000}
    data["intake"][days[3]] = {"status": "replaced", "kcal": 2800}
    yield "trend_confirmed_fast", data
    data = history(185, 180, 178, 176, 174)
    yield (
        "trend_skip_first",
        dict(data, exclude_first_week=True, intake={d: data["intake"][d] for d in days[7:28]}),
    )
    data = history(185, 180, 178, 176, 174)
    del data["intake"][days[27]]
    yield "trend_previous", data


def cases():
    for key, inputs in worked_cases():
        yield key, "solve", inputs
    for key, inputs in household_cases():
        yield key, "solve", inputs
    for key, week in preview_cases():
        yield key, "preview", {"week": week}
    for key, inputs in trend_cases():
        yield key, "calibrate", inputs
