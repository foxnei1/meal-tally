"""Fixed, synthetic inputs for the Milestone 1C menu stress test."""

from copy import deepcopy
from itertools import product
from random import Random

from meal_engine import read

ACTIVITIES = ("1.2", "1.375", "1.55", "1.725")
RATES = ("0.5", "1", "1.5", "2")
AVERAGES = (1500, 1700, 1900, 2100, 2300, 2500)
EQUATIONS = ("female", "male")


def adult(
    equation,
    age,
    inches,
    pounds,
    activity,
    *,
    average=None,
    rate=None,
    protein=110,
    fast=None,
    refeed=2,
    feast=6,
):
    if (average is None) == (rate is None):
        raise ValueError("Select one test goal")
    goal = (
        {"goal_mode": "manual_average", "average": average}
        if rate is None
        else {"goal_mode": "loss_rate", "loss_lb_per_week": rate}
    )
    return {
        "biometrics": {
            "equation": equation,
            "age": age,
            "weight_lb": pounds,
            "height_in": inches,
            "activity": activity,
        },
        **goal,
        "protein": protein,
        "fiber": 25,
        "daily_18_6": True,
        "window_start": "12:00",
        "fast": fast,
        "refeed": refeed,
        "feast": feast,
        "mode": "household",
        "exclude": [],
    }


def households():
    """120 single adults and 30 independently constructed shared-menu pairs."""
    rng = Random(101)
    # Cross each activity and rate six times, balancing equations within each cell.
    cells = list(product(ACTIVITIES, RATES, EQUATIONS, range(3)))
    rng.shuffle(cells)
    for i, (activity, rate, equation, rep) in enumerate(cells):
        # Spread the biometric endpoints across the sample independently of the goal.
        inches = 60 + (i * 7 % 19)
        pounds = 115 + round((i * 37 % 96) * 205 / 95)
        fast = (1, None, None, 1)[i % 4]
        feast = None if i % 5 == 0 else 6
        if i % 8 == 7:
            # Shift all events together, including occasional shifts through Sunday.
            offset = 1 + i // 8 % 6
            schedule = {"fast": (1 + offset) % 7, "refeed": (2 + offset) % 7, "feast": (6 + offset) % 7}
        else:
            schedule = {"fast": fast, "feast": feast}
        person = adult(
            equation,
            rng.randint(21, 70),
            inches,
            pounds,
            activity,
            rate=rate,
            protein=(95, 110, 126)[rep],
            **schedule,
        )
        yield f"S{i + 1:03}", "rate", {"A": person}

    for i, (average, idx) in enumerate(product(AVERAGES, range(4))):
        person = adult(
            EQUATIONS[idx % 2],
            26 + i,
            63 + i % 14,
            138 + 5 * i,
            ACTIVITIES[idx],
            average=average,
            protein=(110, 126)[idx % 2],
            fast=1 if idx < 2 else None,
            feast=None if idx == 2 else 6,
        )
        yield f"S{i + 97:03}", "manual", {"A": person}

    for i in range(30):
        if i < 6:
            # Include both endpoints together, with opposite goals and schedules.
            a = adult(
                "female",
                32 + 3 * i,
                60,
                115,
                "1.2",
                rate=RATES[i % 4],
                protein=95,
                fast=1 if i % 2 else None,
                feast=6 if i % 2 else None,
            )
            b = adult(
                "male",
                45 - i,
                78,
                320,
                "1.725",
                rate=RATES[3 - i % 4],
                protein=126,
                fast=None if i % 2 else 1,
            )
            label = "extreme"
        elif i < 18:
            a = adult(
                "female",
                30 + i,
                63 + i % 5,
                145 + 3 * i,
                ACTIVITIES[i % 4],
                rate=RATES[(i // 3) % 4],
                protein=110,
                fast=1 if i % 2 else None,
            )
            b = adult(
                "male",
                31 + i,
                71 + i % 7,
                206 + 2 * i,
                ACTIVITIES[(i + 1) % 4],
                average=(1900, 2100, 2300)[i % 3],
                protein=126,
                fast=1 if i % 3 == 0 else None,
                feast=5 if i % 4 == 0 else 6,
            )
            label = "mixed"
        else:
            j = i - 18
            a = adult(
                "female",
                35 + j,
                65 + j % 5,
                175 + 3 * j,
                "1.55",
                average=1500 + 50 * j,
                fast=1,
                protein=110,
                feast=None if j % 4 == 3 else 6,
            )
            b = adult(
                "male", 48 - j, 72 + j % 4, 196 + 2 * j, "1.55", average=1900 + 50 * j, protein=126
            )
            label = "manual pair"
        yield f"P{i + 1:03}", label, {"A": a, "B": b}


def cases():
    base = read("example_week.json")
    menus = [base["menu"], *(w["menu"] for w in read("rotations.json"))]
    for case, group, members in households():
        for rotation, menu in enumerate(menus, 1):
            yield (
                case,
                group,
                rotation,
                {
                    "week_start": "2026-12-13",
                    "time_zone": "America/Chicago",
                    "lead": "A",
                    "members": deepcopy(members),
                    "bagging": "individual" if int(case[1:]) % 3 == 0 else "shared_dinner",
                    "menu": deepcopy(menu),
                },
            )
