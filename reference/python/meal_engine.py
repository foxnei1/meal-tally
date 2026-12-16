"""Pure calculations for a selected menu with personal energy targets."""

import json
from collections import defaultdict
from dataclasses import dataclass
from fractions import Fraction as Q
from itertools import product
from math import ceil, lcm, prod
from pathlib import Path

from energy import (
    TargetError,
    calendar,
    estimate,
    number,
    nutrient_floors,
    review,
    review_text,
    rounded,
)
from meal_schedule import meal_schedule

ROOT = Path(__file__).resolve().parent
DAYS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
SLOTS = ("Meal 1", "Snack", "Dinner")
ROLES = ("protein_lever", "carb_lever", "fat_lever")


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"), parse_float=Q)


def allocate(person, *, energy=None):
    fast, feast, refeed = person.get("fast"), person.get("feast"), person.get("refeed", 2)
    active = [refeed] + [day for day in (fast, feast) if day is not None]
    if any(type(day) is not int or day not in range(7) for day in active):
        raise ValueError("Invalid day index")
    if len(set(active)) != len(active):
        raise TargetError("DAY_COLLISION", "Fast, refeed and feast days must be distinct")
    energy = energy or estimate(person)
    budget, cap = energy.budget, energy.tdee
    special = Q(0)
    if feast is not None:
        special = number(person, "feast_kcal") if "feast_kcal" in person else min(cap, Q(6 * budget, 25))
        if not 0 < special <= cap or budget <= special:
            raise TargetError("INVALID_FEAST", "Invalid feast or weekly budget")
    standard_count = 7 - len(active)
    std = (budget - special) / (standard_count + Q(5, 4))
    values = [std] * 7
    values[refeed] = std * Q(5, 4)
    if feast is not None:
        values[feast] = special
    if fast is not None:
        values[fast] = Q(0)
    out = [int(v) for v in values]
    order = sorted(range(7), key=lambda i: (out[i] - values[i], i == feast, i))
    for i in order:
        if sum(out) == budget:
            break
        if i != fast and (i != feast or out[i] + 1 <= cap):
            out[i] += 1
    if sum(out) != budget or any(x <= 0 for i, x in enumerate(out) if i != fast):
        raise ValueError("No positive allocation for every eating day")
    return out


def grid(line):
    if not isinstance(line, dict):
        value = Q(line)
        if value < 0:
            raise ValueError("Negative fixed quantity")
        return [value], 0, "fixed"
    low, base, high, step = (Q(line[k]) for k in ("min", "base", "max", "step"))
    if (
        line["role"] not in ROLES
        or not 0 <= low <= base <= high
        or step <= 0
        or (high - low) % step
        or (base - low) % step
    ):
        raise ValueError(f"Invalid grid {line}")
    return [low + k * step for k in range((high - low) // step + 1)], (base - low) // step, line["role"]


class SlotError(ValueError):
    def __init__(self, slot, reason):
        super().__init__(reason)
        self.slot = slot


def exclusions_for(catalog, member, name):
    exclusions = member.get("exclude")
    if not isinstance(exclusions, list):
        raise ValueError(f"{name} / exclude must be a list of ingredient IDs or tags")
    if exclusions:
        known = {"egg", "fish", "milk", "sesame", "shellfish", "tree_nuts", "wheat"}
        known.update(catalog["ingredients"])
        for food in catalog["ingredients"].values():
            known.update(food.get("tags") or ())
        if any(not isinstance(tag, str) or tag not in known for tag in exclusions):
            raise ValueError(f"{name} / exclude contains an unknown ingredient ID or tag")
    return set(exclusions)


def resolve(catalog, week, name, day):
    member = week["members"][name]
    mode = "household" if name == week["lead"] else member["mode"]
    if mode not in ("household", "dinner_only", "independent"):
        raise ValueError("Unknown menu mode")
    ids = []
    blocked = exclusions_for(catalog, member, name)
    for slot in range(3):
        shared = mode == "household" or (mode == "dinner_only" and slot == 2)
        menu = (week if shared else member).get("menu")
        row = menu[day] if isinstance(menu, (list, tuple)) and day < len(menu) else None
        if not isinstance(row, (list, tuple)) or not slot < len(row) <= 3:
            raise SlotError(slot, "MISSING_SLOT")
        key = row[slot]
        if not isinstance(key, str):
            raise SlotError(slot, "MISSING_SLOT")
        recipe = catalog["meals"].get(key)
        if not recipe or recipe["slot"] != slot:
            raise SlotError(slot, "MISSING_SLOT")
        ids.append(key)
        for food_id in sorted(recipe["lines"]):
            food = catalog["ingredients"][food_id]
            if blocked and (food.get("tags") is None or blocked.intersection([food_id, *food["tags"]])):
                raise SlotError(slot, f"EXCLUSION_CONFLICT {food_id}")
    return tuple(ids)


@dataclass(frozen=True)
class Candidate:
    kcal: int
    protein: int  # milligrams
    fiber: int
    score: tuple
    quantities: tuple  # (slot, ingredient, quantity in catalog units)


def coefficients(food):
    factor = Q(food["gPerUnit"]) / 100
    values = (Q(food["kcal"]), 1000 * Q(food["protein"]), 1000 * Q(food["fiber"]))
    if min(values) < 0 or factor <= 0 or not food["unit"] or not food["state"]:
        raise ValueError("Invalid nutrition basis")
    return tuple(factor * n for n in values)


@dataclass
class SearchStats:
    """Optional per-run counters. No measurements enter the plan or affect scoring."""

    combinations: int = 0
    bounds_rejected: int = 0
    transitions: int = 0
    peak_states: int = 0


def day_options(catalog, ids, target, protein, fiber, refeed, feast, *, stats=None):
    """Enumerate each legal combination once. Retain one best option per energy per band."""
    if not target:
        empty = Candidate(0, 0, 0, (0, 0, 0, 0, 0, 0, ()), ())
        return ({0: empty}, {0: empty}), None
    base = [Q(0)] * 3
    variables, fixed = [], []
    for slot, recipe in enumerate(ids):
        for key, line in sorted(catalog["meals"][recipe]["lines"].items()):
            options, idx, role = grid(line)
            coeff = coefficients(catalog["ingredients"][key])
            if len(options) == 1:
                fixed.append((slot, key, options[0]))
                for j, v in enumerate(coeff):
                    base[j] += options[0] * v
            else:
                variables.append((slot, key, options, idx, role, coeff))

    # Exact common denominator avoids rounding each ingredient or using binary floats.
    den = lcm(
        *(v.denominator for v in base),
        *((q * v).denominator for _, _, opts, _, _, coeff in variables for q in opts for v in coeff),
    )
    start = [int(v * den) for v in base]
    choices = []
    for slot, key, opts, idx, role, coeff in variables:
        choices.append(
            [
                (
                    *(int(q * v * den) for v in coeff),
                    abs(k - idx),
                    -k if refeed and role == "carb_lever" else 0,
                    -k if feast and role == "fat_lever" else 0,
                    k,
                )
                for k, q in enumerate(opts)
            ]
        )

    # All coefficients are nonnegative. The two endpoint vectors give exact
    # inclusive bounds for every grid without traversing impossible days.
    def bound(index, endpoint):
        return rounded(start[index] + sum(opts[endpoint][index] for opts in choices), den)

    tables = ({}, {})
    minimum_kcal = bound(0, 0)
    maximum_kcal, maximum_p, maximum_f = (bound(j, -1) for j in range(3))
    reason = None
    if maximum_p * 100 < protein * 95:
        reason = f"PROTEIN_MAX {maximum_p / 1000:g} g"
    elif maximum_f * 100 < fiber * 88:
        reason = f"FIBER_MAX {maximum_f / 1000:g} g"
    elif minimum_kcal > target + 50:
        reason = f"MIN_ENERGY {minimum_kcal} kcal"
    elif maximum_kcal < target - 50:
        reason = f"MAX_ENERGY {maximum_kcal} kcal"
    if reason:
        if stats is not None:
            stats.bounds_rejected += 1
        return tables, reason

    if stats is not None:
        stats.combinations += prod(len(opts) for opts in choices)
    lowest_with_floors = maximum_kcal
    for combo in product(*choices):
        e, p, f = start
        for item in combo:
            e += item[0]
            p += item[1]
            f += item[2]
        e, p, f = rounded(e, den), rounded(p, den), rounded(f, den)
        error = abs(e - target)
        if p * 100 < protein * 95 or f * 100 < fiber * 88:
            continue
        lowest_with_floors = min(e, lowest_with_floors)
        if error > 50:
            continue
        positions = tuple(x[6] for x in combo)
        score = (
            max(protein - p, 0),
            max(fiber - f, 0),
            error,
            sum(x[3] for x in combo),
            sum(x[4] for x in combo),
            sum(x[5] for x in combo),
            positions,
        )
        if e in tables[1] and score >= tables[1][e].score:
            continue
        qty = fixed + [(v[0], v[1], v[2][k]) for v, k in zip(variables, positions)]
        candidate = Candidate(e, p, f, score, tuple(sorted(qty)))
        tables[1][e] = candidate
        if error <= 15 and p >= protein and f >= fiber:
            tables[0][e] = candidate
    if lowest_with_floors > target + 50:
        return tables, f"MIN_ENERGY_WITH_FLOORS {lowest_with_floors} kcal"
    return tables, None if tables[1] else "NO_COMPATIBLE_PORTIONS"


def combine(options, budget, limit, *, stats=None):
    """Try the exact lower bound on the first three additive criteria first."""
    if any(not day for day in options):
        return None
    # Retain *all* tied kcal values. Weekly error outranks portion movement.
    # If this smaller problem has a solution, no discarded option can beat it.
    preferred = []
    for day in options:
        best = min(p.score[:3] for p in day.values())
        preferred.append({k: p for k, p in day.items() if p.score[:3] == best})
    result = _combine_totals(preferred, budget, limit, stats)
    if result is not None or all(len(a) == len(b) for a, b in zip(preferred, options)):
        return result
    return _combine_totals(options, budget, limit, stats)


def _combine_totals(options, budget, limit, stats):
    """Dynamic program over reachable totals. Prune only using proved bounds."""
    states = {0: ((0, 0, 0, 0, 0, 0, ()), ())}
    for i, day in enumerate(options):
        low = budget - limit - sum(max(d) for d in options[i + 1 :])
        high = budget + limit - sum(min(d) for d in options[i + 1 :])
        next_states = {}
        if stats is not None:
            stats.transitions += len(states) * len(day)
        for subtotal, (score, chosen) in states.items():
            for kcal, pick in day.items():
                total = subtotal + kcal
                if not low <= total <= high:
                    continue
                merged = tuple(a + b for a, b in zip(score, pick.score))
                if total not in next_states or merged < next_states[total][0]:
                    next_states[total] = merged, chosen + (pick,)
        states = next_states
        if stats is not None:
            stats.peak_states = max(stats.peak_states, len(states))
    if not states:
        return None

    def priority(kcal):
        score = states[kcal][0]
        return (*score[:3], abs(kcal - budget), *score[3:])

    return states[min(states, key=priority)][1]


def preview_targets(week):
    """Validate both members before any portion search, even when menus are infeasible."""
    dates = calendar(week)
    previews = {}
    for name, person in sorted(week["members"].items()):
        # Pre-1.2 weeks can have a household feast. Explicit null means off.
        feast = person.get("feast", week.get("feast"))
        try:
            energy = estimate(person)
            targets = allocate({**person, "feast": feast}, energy=energy)
            floors = nutrient_floors(person)
            schedule = meal_schedule(person, dates, week.get("time_zone"))
        except TargetError as error:
            raise TargetError(error.code, str(error), name) from error
        except ValueError as error:
            raise ValueError(f"{name} / {error}") from error
        previews[name] = {
            "targets": targets,
            "floors": floors,
            "energy": energy,
            "dates": dates,
            "schedule": schedule,
            "warnings": review(name, energy, dates, person.get("fast"), targets, stage="target"),
        }
    return previews


def solve_member(
    catalog, week, name, *, options_for_day=day_options, preview=None, stats=None, cancelled=None
):
    person = week["members"][name]
    feast = person.get("feast", week.get("feast"))
    if preview is None:
        preview = preview_targets(week)[name]
    targets, floors = preview["targets"], preview["floors"]
    menus, tables = [], []
    for i, target in enumerate(targets):
        if cancelled is not None and cancelled(name, i):
            raise InterruptedError
        try:
            ids = resolve(catalog, week, name, i) if target else ()
        except SlotError as error:
            return {
                **preview,
                "status": "infeasible",
                "day": i,
                "slot": error.slot,
                "reason": str(error),
            }
        except ValueError as error:
            return {**preview, "status": "infeasible", "day": i, "reason": str(error)}
        options, reason = options_for_day(
            catalog,
            ids,
            target,
            *floors,
            i == person.get("refeed", 2),
            i == feast,
            **({"stats": stats} if stats is not None else {}),
        )
        if reason:
            return {**preview, "status": "infeasible", "day": i, "reason": reason}
        menus.append(ids)
        tables.append(options)
    budget = sum(targets)
    for b, (status, limit) in enumerate((("optimal", 105), ("approximate", budget // 40))):
        result = combine([pair[b] for pair in tables], budget, limit, stats=stats)
        if result:
            warnings = review(
                name,
                preview["energy"],
                preview["dates"],
                person.get("fast"),
                [day.kcal for day in result],
                stage="resolved",
            )
            return {
                **preview,
                "warnings": preview["warnings"] + warnings,
                "status": status,
                "days": result,
                "menu": menus,
            }
    return {**preview, "status": "infeasible", "day": None, "reason": "WEEKLY_DRIFT"}


@dataclass(frozen=True)
class Bag:
    day: int
    ingredient: str
    recipe: str
    portions: dict
    raw: Q
    fish_warning: bool
    # No cooking schedule in the seed library has been verified.
    schedule_status: str = "NO_VERIFIED_SCHEDULE"


def supplies(catalog, week, plans):
    groups = defaultdict(dict)
    totals = defaultdict(lambda: defaultdict(Q))
    if week["bagging"] not in {"shared_dinner", "individual"}:
        raise ValueError("Unknown bag mode")
    for name, plan in plans.items():
        person = week["members"][name]
        for day, choice in enumerate(plan["days"]):
            for slot, key, qty in choice.quantities:
                if not qty:
                    continue
                food = catalog["ingredients"][key]
                if "yield" not in food:
                    totals[key][name] += qty
                    continue
                shared = (
                    week["bagging"] == "shared_dinner"
                    and slot == 2
                    and (name == week["lead"] or person["mode"] != "independent")
                )
                recipe = plan["menu"][day][slot]
                group = (
                    day,
                    key,
                    recipe,
                    slot,
                    plan["schedule"]["meal_times"][day][slot],
                    "" if shared else name,
                )
                groups[group][name] = qty

    bags = []
    for (day, key, recipe, *_), portions in sorted(groups.items()):
        food = catalog["ingredients"][key]
        y = Q(food["yield"])
        if not 0 < y <= 1 or food["unit"] != "oz" or food["state"] != "cooked":
            raise ValueError("Bags need cooked ounces and a valid yield")
        cooked = sum(portions.values())
        raw = Q(ceil(2 * cooked / y), 2)
        bags.append(Bag(day, key, recipe, portions, raw, "fish" in food["tags"]))
        for name, plated in portions.items():
            totals[key][name] += raw * plated / cooked

    groceries = {}
    for key, shares in sorted(totals.items()):
        required = sum(shares.values())
        pack = Q(catalog["ingredients"][key].get("pack", 0))
        buy = ceil(required / pack) * pack if pack else required
        groceries[key] = {
            "shares": dict(shares),
            "required": required,
            "buy": buy,
            "surplus": buy - required,
        }
    return bags, groceries


def solve(catalog, week, *, options_for_day=day_options, stats=None, cancelled=None):
    if len(week["menu"]) != 7 or week["lead"] not in week["members"]:
        raise ValueError("Provide seven menu days and one lead")
    targets = preview_targets(week)
    for name, member in week["members"].items():
        exclusions_for(catalog, member, name)
    try:
        plans = {
            name: solve_member(
                catalog,
                week,
                name,
                options_for_day=options_for_day,
                preview=preview,
                stats=stats,
                cancelled=cancelled,
            )
            for name, preview in targets.items()
        }
    except InterruptedError:
        return {"status": "search_incomplete", "plans": {}, "bags": [], "groceries": {}}
    outcomes = {p["status"] for p in plans.values()}
    if "infeasible" in outcomes:
        return {"status": "infeasible", "plans": plans, "bags": [], "groceries": {}}
    bags, groceries = supplies(catalog, week, plans)
    status = "approximate" if "approximate" in outcomes else "optimal"
    return {"status": status, "plans": plans, "bags": bags, "groceries": groceries}


def show_budget(name, plan):
    energy = plan["energy"]
    print(name, energy.goal_mode, f"  {energy.budget:,} kcal/week  {float(energy.average):.2f} kcal/day")
    if energy.bmr is None:
        print("  Supplied TDEE. Biometric review flags unavailable.")
    else:
        print(f"  Resting estimate {float(energy.bmr):.2f}  TDEE {float(energy.tdee):.2f} kcal/day")
    protein, fiber = plan["floors"]
    print(f"  Eating-day floors  {protein / 1000:g} g protein  {fiber / 1000:g} g fiber")
    print("  Sun to Sat  " + "  ".join(map(str, plan["targets"])))
    schedule = plan["schedule"]
    if schedule["daily_18_6"]:
        start, end = schedule["window"]
        print(f"  Daily 18:6  {start} to {end} local time on every eating day")
        gap = schedule["fast_interval"]
        if gap:
            print(
                f"  Window closes {gap['window_close']}  Next meal {gap['next_meal']}  "
                f"Planned gap {gap['minutes'] / 60:g} hours"
            )
    else:
        print("  Daily 18:6 off")
    for warning in plan["warnings"]:
        print("  Review", review_text(warning))


def main():
    from argparse import ArgumentParser

    parser = ArgumentParser(
        description="Calculate a Meal Tally pilot week without saving personal data."
    )
    parser.add_argument("week", nargs="?", type=Path, help="Optional local week JSON")
    parser.add_argument(
        "--targets-only", action="store_true", help="Preview personal targets before solving"
    )
    args = parser.parse_args()
    try:
        week = read(args.week.resolve()) if args.week else read("example_week.json")
        if args.targets_only:
            for name, plan in preview_targets(week).items():
                show_budget(name, plan)
            return 0
        catalog = read("catalog.json")
        result = solve(catalog, week)
    except KeyboardInterrupt:
        result = {"status": "search_incomplete"}
    except (ValueError, OSError) as error:
        parser.error(str(error))
    if result["status"] == "search_incomplete":
        print("Search interrupted. No week was produced.")
        return 130
    for name, plan in result["plans"].items():
        show_budget(name, plan)
        print(name, plan["status"])
        if "reason" in plan:
            day = DAYS[plan["day"]] if plan["day"] is not None else "Week"
            slot = f" {SLOTS[plan['slot']]}" if "slot" in plan else ""
            print(day + slot, plan["reason"])
            continue
        for i, choice in enumerate(plan.get("days", [])):
            if not choice.quantities:
                print(DAYS[i], "no meals")
                continue
            print(
                f"{DAYS[i]}  {choice.kcal}/{plan['targets'][i]} kcal   "
                f"{choice.protein / 1000:g}/{plan['floors'][0] / 1000:g} g protein   "
                f"{choice.fiber / 1000:g}/{plan['floors'][1] / 1000:g} g fiber"
            )
            for slot, recipe in enumerate(plan["menu"][i]):
                amounts = []
                for s, key, q in choice.quantities:
                    if slot == s:
                        food = catalog["ingredients"][key]
                        amounts.append(f"{food['name']} {float(q):g} {food['unit']}")
                print(
                    "   ",
                    plan["schedule"]["meal_times"][i][slot],
                    catalog["meals"][recipe]["name"],
                    " / ".join(amounts),
                )
    if result["status"] == "infeasible":
        return 1
    if result["status"] == "approximate":
        print("Preview only. Review the misses before accepting this week.")
    print("Dinner bags")
    for bag in result["bags"]:
        split = ", ".join(f"{m} {float(q):g} oz" for m, q in bag.portions.items())
        print(DAYS[bag.day], bag.ingredient, f"{float(bag.raw):g} oz raw, cooked", split)
        print(bag.schedule_status)
        if bag.fish_warning:
            print("Remove vacuum packaging from frozen fish before refrigerator thawing.")
    print("Groceries")
    for key, row in result["groceries"].items():
        food = catalog["ingredients"][key]
        state = "raw" if "yield" in food else food["state"]
        print(
            food["name"],
            state,
            f"{float(row['required']):g} needed, buy {float(row['buy']):g} {food['unit']}",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
