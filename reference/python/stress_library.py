"""Test households still missing a strict week against the full shared library.

This is a coverage experiment. Never edit a household's plan or loosen a goal.
"""

from collections import Counter, defaultdict
from copy import deepcopy
from itertools import product

from meal_engine import DAYS, solve
from stress_audit import nearest
from stress_cases import cases


def meal_ranges(auditor):
    slots = [[], [], []]
    bounds = {}
    for key, meal in sorted(auditor.catalog["meals"].items()):
        slots[meal["slot"]].append(key)
        energy = [v[0] for v in auditor.variants(key)]
        bounds[key] = min(energy), max(energy)
    return {
        row: tuple(nearest(sum(bounds[k][i] for k in row)) for i in (0, 1)) for row in product(*slots)
    }


def candidate_menus(ranges, targets):
    """Filter using only necessary energy bounds, allowing the full review band."""
    active = [t for t in targets if t]
    if not active:
        return [], None
    upper = min(active) + 50
    lower = max(active) - 50
    eligible = [ids for ids, (lo, hi) in ranges.items() if lo <= upper and hi >= lower]
    if eligible:
        return eligible, None
    if all(lo > upper for lo, _ in ranges.values()):
        return [], "below_library_min"
    if all(hi < lower for _, hi in ranges.values()):
        return [], "above_library_max"
    return [], "shared_range"


def pick_day(auditor, eligible, targets, people, original, used):
    """Prefer a strict day. Check every eligible triple before concluding no fit."""

    def priority(row):
        return (row[2] in used, sum(a != b for a, b in zip(row, original)), row)

    fallback = None
    for row in sorted(eligible, key=priority):
        allowed = [auditor.allowed(row, p, t)[0] for p, t in zip(people, targets)]
        if all(strict for strict, _ in allowed):
            return row
        if fallback is None and all(relaxed for _, relaxed in allowed):
            fallback = row
    return fallback


def explore(auditor, ranges, week, targets):
    # One impossible date proves there is no complete shared week.
    days = list(zip(*targets))
    candidates = []
    for day, values in enumerate(days):
        eligible, reason = candidate_menus(ranges, values)
        if reason:
            return {"status": "infeasible", "reason": reason, "day": DAYS[day]}
        candidates.append(eligible)

    trial = deepcopy(week)
    used = set()
    for day, eligible in enumerate(candidates):
        if not eligible:  # Neither diner eats. Retain their original selections.
            continue
        row = pick_day(auditor, eligible, days[day], week["members"].values(), week["menu"][day], used)
        if not row:
            return {"status": "infeasible", "reason": "no_compatible_triple", "day": DAYS[day]}
        trial["menu"][day] = list(row)
        used.add(row[2])
    result = solve(auditor.catalog, trial)
    auditor.verify(trial, result)
    if result["status"] == "infeasible":
        # One combination missing the weekly band cannot rule out other combinations.
        return {"status": "unresolved", "reason": "weekly_drift"}
    warnings = sorted({w["code"] for p in result["plans"].values() for w in p["warnings"]})
    return {
        "status": result["status"],
        "menu": " | ".join(" ".join(row) for row in trial["menu"]),
        "distinct_dinners": len(used),
        "warnings": " ".join(warnings),
    }


def best(statuses):
    return next(s for s in ("optimal", "approximate", "infeasible") if s in statuses)


def coverage(auditor, rows, members):
    ranges = meal_ranges(auditor)
    trials = defaultdict(list)
    targets = defaultdict(list)
    for r in rows:
        trials[r["case"]].append(r)
    for m in members:
        if int(m["menu"]) == 1:
            targets[m["case"]].append(list(map(int, m["targets"].split())))
    out = []
    for key, group, rotation, week in cases():
        if rotation != 1:
            continue
        results = trials[key]
        fixed = {r["status"] for r in results}
        edited = fixed | {r["after_swap"] for r in results}
        row = {
            "case": key,
            "group": group,
            "fixed": best(fixed),
            "up_to_one_swap": best(edited),
            "status": best(edited),
            "reason": "",
            "day": "",
            "menu": "",
            "distinct_dinners": "",
            "warnings": "",
        }
        if row["status"] != "optimal":
            alternative = explore(auditor, ranges, week, targets[key])
            # Preserve an existing review-band witness if we cannot improve it.
            if row["status"] == "approximate":
                assert alternative["status"] != "infeasible"
            if row["status"] == "infeasible" or alternative["status"] == "optimal":
                row.update(alternative)
        out.append(row)
    print("Best demonstrated coverage", dict(Counter(r["status"] for r in out)), flush=True)
    return out
