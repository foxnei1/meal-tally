"""Run Milestone 1C with reproducible case records and separate machine timings."""

import argparse
import csv
from collections import Counter
from copy import deepcopy
from dataclasses import asdict
from pathlib import Path
from time import perf_counter_ns

from meal_engine import DAYS, SLOTS, SearchStats, read, solve
from meal_library import validate_catalog
from stress_audit import Auditor, household_status, week_status
from stress_cases import cases
from stress_library import coverage

OUT = Path(__file__).resolve().parents[2] / "docs" / "stress"


def swap_test(auditor, week, result, day):
    """Test every same-slot alternative on the only blocked day, unchanged targets.

    Find a witness using independent reachability. Rerun the chosen swap in the
    real engine and audit the entire result including the household purchases.
    """
    catalog = auditor.catalog
    menu = week["menu"]
    options = {}
    for name, p in week["members"].items():
        targets = result["plans"][name]["targets"]
        options[name] = [auditor.allowed(row, p, t)[0] for row, t in zip(menu, targets)]
    candidates = []
    for key, meal in sorted(catalog["meals"].items()):
        slot = meal["slot"]
        if menu[day][slot] == key:
            continue
        row = list(menu[day])
        row[slot] = key
        states = set()
        for name, p in week["members"].items():
            plan = result["plans"][name]
            options[name][day] = auditor.allowed(row, p, plan["targets"][day])[0]
            states.add(week_status(options[name], sum(plan["targets"])))
        state = household_status(states)
        if state != "infeasible":
            candidates.append((state != "optimal", slot, key))
    if not candidates:
        return {"after_swap": "infeasible"}
    review, slot, key = min(candidates)
    edit = deepcopy(week)
    edit["menu"][day][slot] = key
    revised = solve(catalog, edit)
    auditor.verify(edit, revised)
    assert revised["status"] == ("approximate" if review else "optimal")
    return {
        "after_swap": revised["status"],
        "slot": SLOTS[slot],
        "before": menu[day][slot],
        "after": key,
    }


def member_row(week, name, plan, issues):
    person = week["members"][name]
    row = {
        "adult": name,
        **person["biometrics"],
        "goal_mode": person["goal_mode"],
        "average": person.get("average"),
        "loss_lb_per_week": person.get("loss_lb_per_week"),
        "protein_g": person["protein"],
        "fiber_g": person["fiber"],
        **{k: DAYS[person[k]] if person[k] is not None else "off" for k in ("fast", "refeed", "feast")},
        "budget": plan["energy"].budget,
        "targets": " ".join(map(str, plan["targets"])),
        "status": plan["status"],
        "actuals": " ".join(str(d.kcal) for d in plan.get("days", ())),
        "weekly_delta": sum(d.kcal for d in plan["days"]) - sum(plan["targets"])
        if "days" in plan
        else None,
        "max_abs_error": None,
        "protein_shortfall_mg": None,
        "fiber_shortfall_mg": None,
        "first_block": plan.get("reason", "").split(" ")[0],
        "blocked_dates": " | ".join(f"{plan['dates'][d]} {reason}" for d, reason in issues.items()),
        "warnings": " ".join(sorted({f["code"] for f in plan["warnings"]})),
    }
    if "days" in plan:
        eating = [(d, t) for d, t in zip(plan["days"], plan["targets"]) if t]
        row.update(
            max_abs_error=max(abs(d.kcal - t) for d, t in eating),
            protein_shortfall_mg=max(0, plan["floors"][0] - min(d.protein for d, _ in eating)),
            fiber_shortfall_mg=max(0, plan["floors"][1] - min(d.fiber for d, _ in eating)),
        )
    return row


def run_case(auditor, case, group, rotation, week):
    stats = SearchStats()
    start = perf_counter_ns()
    result = solve(auditor.catalog, week, stats=stats)
    runtime = (perf_counter_ns() - start) / 1e6
    issues = auditor.verify(week, result)
    blocked = sorted({day for days in issues.values() for day in days})
    trial = {"case": case, "group": group, "menu": rotation}
    people = [{**trial, **member_row(week, n, p, issues[n])} for n, p in result["plans"].items()]
    row = {
        **trial,
        "bagging": week["bagging"],
        "status": result["status"],
        "blocked_days": " ".join(DAYS[i] for i in blocked),
        "after_swap": "",
        "slot": "",
        "before": "",
        "after": "",
        "bags": len(result["bags"]),
        "purchases": len(result["groceries"]),
        **asdict(stats),
    }
    if len(blocked) == 1:
        row.update(swap_test(auditor, week, result, blocked[0]))
    return row, people, runtime


def matrix():
    if not __debug__:
        raise RuntimeError("Run the independent checks with Python assertions enabled")
    catalog = read("catalog.json")
    validate_catalog(catalog)
    auditor = Auditor(catalog)
    rows, members, times = [], [], []
    for key, group, rotation, week in cases():
        try:
            row, people, elapsed = run_case(auditor, key, group, rotation, week)
        except AssertionError as error:
            raise AssertionError(f"{key} menu {rotation} failed independent checks: {error}") from error
        rows.append(row)
        members.extend(people)
        times.append(
            {
                "case": key,
                "menu": rotation,
                "milliseconds": round(elapsed, 3),
                "status": row["status"],
                "combinations": row["combinations"],
                "transitions": row["transitions"],
                "peak_states": row["peak_states"],
            }
        )
        if len(rows) % 90 == 0:
            print(len(rows), "household weeks verified", flush=True)
    return rows, members, times, coverage(auditor, rows, members)


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUT)
    parser.add_argument(
        "--measure", action="store_true", help="Refresh the machine-specific slowest ten"
    )
    args = parser.parse_args()
    rows, members, times, households = matrix()
    args.output.mkdir(exist_ok=True, parents=True)
    write_csv(args.output / "weeks.csv", rows)
    write_csv(args.output / "members.csv", members)
    write_csv(args.output / "coverage.csv", households)
    times.sort(key=lambda x: x["milliseconds"], reverse=True)
    if args.measure:
        write_csv(args.output / "slowest.csv", times[:10])
    for title, field, entries in [
        ("Households", "status", rows),
        ("Swaps", "after_swap", rows),
        ("Members", "status", members),
        ("First blocks", "first_block", members),
    ]:
        print(title, dict(Counter(e[field] for e in entries if e[field])))
    print("Slowest", times[0])


if __name__ == "__main__":
    main()
