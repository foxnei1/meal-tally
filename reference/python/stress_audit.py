"""Independent checks for the 1C synthetic households. No engine imports.

These cases use pounds, inches, an explicit daily protein floor, one fiber floor
and a fully shared menu. Reject changes outside that scope rather than skipping checks.
"""

from collections import Counter, defaultdict
from datetime import date, timedelta
from fractions import Fraction as Q
from functools import lru_cache
from itertools import product
from math import ceil, floor, lcm


def nearest(value):
    return floor(value + Q(1, 2))


def check_budget(person, plan, start):
    bio = person["biometrics"]
    kg = Q(bio["weight_lb"]) * 45359237 / 100000000
    cm = Q(bio["height_in"]) * 254 / 100
    bmr = kg * 10 + cm * 25 / 4 - bio["age"] * 5 + {"male": 5, "female": -161}[bio["equation"]]
    tdee = bmr * Q(bio["activity"])
    if person["goal_mode"] == "loss_rate":
        budget = nearest(7 * (tdee - 500 * Q(person["loss_lb_per_week"])))
    else:
        assert person["goal_mode"] == "manual_average"
        budget = nearest(person["average"] * 7)
    e = plan["energy"]
    assert (e.bmr, e.tdee, e.budget, e.average) == (bmr, tdee, budget, Q(budget, 7))
    assert (e.equation, e.goal_mode, e.weight_lb) == (
        bio["equation"],
        person["goal_mode"],
        bio["weight_lb"],
    )
    assert plan["floors"] == [person["protein"] * 1000, person["fiber"] * 1000]
    assert plan["dates"] == tuple(
        (date.fromisoformat(start) + timedelta(days=i)).isoformat() for i in range(7)
    )

    # Express a refeed as five shares and a standard day as four.
    fast, feast = person["fast"], person["feast"]
    # The December matrix keeps the same Chicago window on every eating day,
    # including the two higher-calorie days. Check even infeasible previews.
    schedule = plan["schedule"]
    assert person["daily_18_6"] and schedule["daily_18_6"] and schedule["window"] == ("12:00", "18:00")
    assert schedule["meal_times"] == tuple(
        () if day == fast else ("12:00", "15:00", "17:30") for day in range(7)
    )
    gap = schedule["fast_interval"]
    if fast is None:
        assert gap is None
    else:
        assert gap["minutes"] == 42 * 60
    share = [0 if i in (fast, feast) else 5 if i == person["refeed"] else 4 for i in range(7)]
    reserve = min(tdee, Q(24 * budget, 100)) if feast is not None else 0
    amounts = [
        reserve if i == feast else Q(budget - reserve) * n / sum(share) for i, n in enumerate(share)
    ]
    targets = [floor(x) for x in amounts]
    eligible = [i for i in range(7) if i != fast and (i != feast or targets[i] < floor(tdee))]
    eligible.sort(key=lambda i: (amounts[i] % 1, i != feast), reverse=True)
    for i in eligible[: budget - sum(targets)]:
        targets[i] += 1
    assert targets == plan["targets"] and sum(targets) == budget
    assert all((k == 0) == (i == fast) for i, k in enumerate(targets))


def check_flags(name, person, plan):
    bio = person["biometrics"]
    threshold = 1200 if bio["equation"] == "female" else 1500
    dates = plan["dates"]
    expected = []
    totals = {"target": plan["targets"]}
    if "days" in plan:
        totals["resolved"] = [d.kcal for d in plan["days"]]
    for stage, values in totals.items():
        avg = Q(sum(values), 7)
        if avg < threshold:
            expected.append(("LOW_AVERAGE", stage, dates, avg, threshold, "kcal/day"))
            if person["fast"] is not None:
                expected.append(
                    (
                        "FAST_WITH_LOW_AVERAGE",
                        stage,
                        (dates[person["fast"]],),
                        avg,
                        threshold,
                        "kcal/day",
                    )
                )
        for day, kcal in enumerate(values):
            if day != person["fast"] and kcal < threshold:
                expected.append(("LOW_EATING_DAY", stage, (dates[day],), kcal, threshold, "kcal/day"))
    rate = (plan["energy"].tdee - Q(sum(totals["target"]), 7)) / 500
    limit = Q(bio["weight_lb"], 100)
    if rate > limit:
        expected.append(("HIGH_IMPLIED_LOSS", "target", dates, rate, limit, "lb/week"))
    assert all(f["member"] == name for f in plan["warnings"])
    assert Counter(expected) == Counter(
        (f["code"], f["stage"], f["dates"], f["value"], f["threshold"], f["unit"])
        for f in plan["warnings"]
    )


def grid_values(line):
    if not isinstance(line, dict):
        return [Q(line)]
    low, high, step = map(Q, (line["min"], line["max"], line["step"]))
    return [low + k * step for k in range(1 + (high - low) // step)]


def nutrients(food, qty):
    grams = Q(food["gPerUnit"]) * qty
    return grams * Q(food["kcal"]) / 100, grams * Q(food["protein"]) * 10, grams * Q(food["fiber"]) * 10


def check_portions(catalog, week, person, plan):
    assert len(plan["days"]) == len(plan["menu"]) == 7
    strict = plan["status"] == "optimal"
    for i, day in enumerate(plan["days"]):
        if i == person["fast"]:
            assert not day.quantities and not plan["menu"][i]
            assert (day.kcal, day.protein, day.fiber) == (0, 0, 0)
            continue
        ids = week["menu"][i]
        assert list(plan["menu"][i]) == ids
        expected = {}
        for slot, recipe in enumerate(ids):
            meal = catalog["meals"][recipe]
            assert meal["slot"] == slot
            for key, line in meal["lines"].items():
                expected[slot, key] = grid_values(line)
        sums = [Q(0)] * 3
        for slot, key, q in day.quantities:
            assert q in expected.pop((slot, key))
            sums = [x + y for x, y in zip(sums, nutrients(catalog["ingredients"][key], q))]
        assert not expected
        assert tuple(map(nearest, sums)) == (day.kcal, day.protein, day.fiber)
        assert abs(day.kcal - plan["targets"][i]) <= (15 if strict else 50)
        assert day.protein >= person["protein"] * (1000 if strict else 950)
        assert day.fiber >= person["fiber"] * (1000 if strict else 880)
    delta = sum(d.kcal for d in plan["days"]) - sum(plan["targets"])
    assert abs(delta) <= (105 if strict else Q(sum(plan["targets"]), 40))


def check_supplies(catalog, week, result):
    if result["status"] == "infeasible":
        assert not result["bags"] and not result["groceries"]
        return
    shares = defaultdict(Counter)
    portions = {}
    for name, plan in result["plans"].items():
        for i, day in enumerate(plan["days"]):
            for slot, key, amount in day.quantities:
                if not amount:
                    continue
                if "yield" in catalog["ingredients"][key]:
                    assert slot == 2
                    portions[i, key, name] = amount
                else:
                    shares[key][name] += amount
    for bag in result["bags"]:
        key = bag.ingredient
        food = catalog["ingredients"][key]
        assert bag.recipe == week["menu"][bag.day][2]
        assert bag.fish_warning == ("fish" in food["tags"])
        if week["bagging"] == "individual":
            assert len(bag.portions) == 1
        else:
            assert set(bag.portions) == {m for d, k, m in portions if d == bag.day and k == key}
        raw = {}
        for name, amount in bag.portions.items():
            assert amount == portions.pop((bag.day, key, name))
            raw[name] = amount / Q(food["yield"])
        total = sum(raw.values())
        assert total <= bag.raw < total + Q(1, 2) and (2 * bag.raw) % 1 == 0
        for name, x in raw.items():
            shares[key][name] += x * bag.raw / total
    assert not portions and set(shares) == set(result["groceries"])
    for key, amounts in shares.items():
        item = result["groceries"][key]
        required = sum(amounts.values())
        assert item["shares"] == dict(amounts) and required == item["required"]
        pack = Q(catalog["ingredients"][key].get("pack", required))
        assert item["buy"] == ceil(required / pack) * pack == required + item["surplus"]


class Auditor:
    """Enumerate each meal separately, then join the three slots without any scoring.

    For a fixed fiber floor the highest attainable protein at each kcal is a
    sufficient statistic for feasibility. Cache this only inside one audit.
    """

    def __init__(self, catalog):
        self.catalog = catalog
        self.variants = lru_cache(None)(self._variants)
        self.spectrum = lru_cache(512)(self._spectrum)

    def _variants(self, recipe):
        lines = self.catalog["meals"][recipe]["lines"]
        options = [
            [nutrients(self.catalog["ingredients"][k], q) for q in grid_values(line)]
            for k, line in lines.items()
        ]
        return {tuple(map(sum, zip(*foods))) for foods in product(*options)}

    def _spectrum(self, ids, fiber):
        slots = [self.variants(k) for k in ids]
        # Convert exact meal sums to integers just for the Cartesian join.
        den = lcm(*(v.denominator for slot in slots for row in slot for v in row))
        groups = [[(int(e * den), int(p * den), int(f * den)) for e, p, f in slot] for slot in slots]
        best = ({}, {})
        low, high = None, None
        for (a, b, c), (d, e, f), (g, h, i) in product(*groups):
            kcal = ((a + d + g) * 2 + den) // (2 * den)
            protein = ((b + e + h) * 2 + den) // (2 * den)
            mg = ((c + f + i) * 2 + den) // (2 * den)
            if low is None or kcal < low:
                low = kcal
            if high is None or kcal > high:
                high = kcal
            if mg >= fiber * 1000 and protein > best[0].get(kcal, -1):
                best[0][kcal] = protein
            if mg >= fiber * 880 and protein > best[1].get(kcal, -1):
                best[1][kcal] = protein
        return low, high, best

    def allowed(self, ids, person, target):
        if target == 0:
            return ({0}, {0}), None
        low, high, best = self.spectrum(tuple(ids), person["fiber"])
        strict, relaxed = (
            {k - target for k in range(target - gap, target + gap + 1) if table.get(k, -1) >= floor_mg}
            for gap, table, floor_mg in [
                (15, best[0], person["protein"] * 1000),
                (50, best[1], person["protein"] * 950),
            ]
        )
        reason = None
        if not relaxed:
            with_floors = [e for e, p in best[1].items() if p >= person["protein"] * 950]
            if not with_floors:
                max_p, max_f = (
                    nearest(sum(max(v[j] for v in self.variants(k)) for k in ids)) for j in (1, 2)
                )
                if max_p < person["protein"] * 950:
                    reason = f"PROTEIN_MAX {max_p / 1000:g} g"
                else:
                    assert max_f < person["fiber"] * 880
                    reason = f"FIBER_MAX {max_f / 1000:g} g"
            elif low > target + 50:
                reason = f"MIN_ENERGY {low} kcal"
            elif high < target - 50:
                reason = f"MAX_ENERGY {high} kcal"
            elif min(with_floors) > target + 50:
                reason = f"MIN_ENERGY_WITH_FLOORS {min(with_floors)} kcal"
            else:
                reason = "NO_COMPATIBLE_PORTIONS"
        return (strict, relaxed), reason

    def verify(self, week, result):
        assert __debug__, "Stress checks require assertions"
        assert set(result["plans"]) == set(week["members"])
        issues = {}
        states = set()
        for name, person in week["members"].items():
            assert person["mode"] == "household" and not person["exclude"]
            plan = result["plans"][name]
            check_budget(person, plan, week["week_start"])
            check_flags(name, person, plan)
            options = []
            issues[name] = {}
            for day, row in enumerate(week["menu"]):
                choices, reason = self.allowed(row, person, plan["targets"][day])
                options.append(choices)
                if reason:
                    issues[name][day] = reason
            status = week_status(options, sum(plan["targets"]))
            assert plan["status"] == status, (name, plan["status"], status)
            states.add(status)
            if status == "infeasible":
                first = next(iter(issues[name]), None)
                assert plan["day"] == first and "days" not in plan
                expected = issues[name].get(first, "WEEKLY_DRIFT")
                assert plan["reason"] == expected, (plan["reason"], expected)
            else:
                check_portions(self.catalog, week, person, plan)
        assert result["status"] == household_status(states)
        check_supplies(self.catalog, week, result)
        return issues


def week_status(options, budget):
    if all(s for s, _ in options):
        # Seven strict daily misses cannot exceed the 105 kcal limit.
        return "optimal"
    if not all(r for _, r in options):
        return "infeasible"
    # Bit i marks a reachable cumulative error of i - (50 * days).
    bits = 1
    for _, errors in options:
        previous, bits = bits, 0
        for delta in errors:
            bits |= previous << (50 + delta)
    limit = min(350, budget // 40)
    return "approximate" if (bits >> (350 - limit)) & ((1 << (2 * limit + 1)) - 1) else "infeasible"


def household_status(statuses):
    return next(k for k in ("infeasible", "approximate", "optimal") if k in statuses)
