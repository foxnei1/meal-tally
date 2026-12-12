"""Generate or check version 1 of the Meal Tally calculation fixtures."""

import argparse
import hashlib
import json
import re
from dataclasses import asdict
from difflib import unified_diff
from fractions import Fraction
from itertools import islice

from calibration import calibrate
from energy import TargetError
from fixture_cases import cases
from meal_engine import ROOT, preview_targets, read, solve

FIXTURES = ROOT / "tests" / "fixtures"


def exact(value):
    """Keep JSON.parse lossless. Only numeric fields may contain rational strings."""
    if isinstance(value, Fraction):
        return exact(value.numerator) if value.denominator == 1 else str(value)
    if isinstance(value, (list, tuple)):
        return [exact(item) for item in value]
    if isinstance(value, dict):
        return {key: exact(v) for key, v in value.items()}
    if value is None or isinstance(value, (bool, str)):
        return value
    if type(value) is int and abs(value) < 2**53:
        return value
    raise ValueError(f"Nonportable fixture value {value!r}")


def encode(value):
    return (json.dumps(exact(value), sort_keys=True, indent=2, allow_nan=False) + "\n").encode("ascii")


def failure(plan):
    code, _, detail = plan["reason"].partition(" ")
    reason = {"code": code, "day": plan["day"]}
    if "slot" in plan:
        reason["slot"] = plan["slot"]
    if code == "EXCLUSION_CONFLICT":
        reason["ingredient"] = detail
    elif detail:
        value, unit = detail.split()
        if unit == "g":
            reason["bound_mg"] = Fraction(value) * 1000
        elif unit == "kcal":
            reason["bound_kcal"] = int(value)
        else:
            raise ValueError(plan["reason"])
    return reason


def member_result(plan):
    e = plan["energy"]
    protein, fiber = plan["floors"]
    result = {
        "energy": {**asdict(e), "average": e.average, "implied_loss": e.implied_loss},
        "protein_floor_mg": protein,
        "fiber_floor_mg": fiber,
        **{k: plan[k] for k in ("targets", "dates", "schedule", "warnings")},
    }
    if "status" not in plan:
        return result
    result["status"] = plan["status"]
    if "reason" in plan:
        result["reason"] = failure(plan)
        return result
    result["weekly_kcal"] = sum(day.kcal for day in plan["days"])
    result["delta_kcal"] = result["weekly_kcal"] - e.budget
    result["days"] = []
    for day, target, menu in zip(plan["days"], plan["targets"], plan["menu"], strict=True):
        meals = [{"recipe": key, "quantities": {}} for key in menu]
        for slot, ingredient, amount in day.quantities:
            meals[slot]["quantities"][ingredient] = amount
        result["days"].append(
            {
                "kcal": day.kcal,
                "delta_kcal": day.kcal - target,
                "protein_mg": day.protein,
                "delta_protein_mg": day.protein - (protein if target else 0),
                "fiber_mg": day.fiber,
                "delta_fiber_mg": day.fiber - (fiber if target else 0),
                "meals": meals,
            }
        )
    return result


def evaluate(operation, inputs, seed):
    """Evaluate only the portable input. No fixture expectations enter this path."""
    if operation == "calibrate":
        return calibrate(**inputs)
    if operation == "preview":
        try:
            plans = preview_targets(inputs["week"])
        except TargetError as error:
            return {"status": "invalid", "reason": {"member": error.member, "code": error.code}}
        return {"status": "valid", "plans": {key: member_result(p) for key, p in plans.items()}}
    if operation != "solve":
        raise ValueError(operation)
    interrupt = inputs.get("interrupt_before")
    catalog = inputs.get("catalog", seed)
    result = solve(
        catalog,
        inputs["week"],
        cancelled=lambda member, day: interrupt == {"member": member, "day": day},
    )
    return {
        "status": result["status"],
        "plans": {key: member_result(p) for key, p in result["plans"].items()},
        "bags": [asdict(bag) for bag in result["bags"]],
        "groceries": result["groceries"],
    }


def generate():
    seed = read("catalog.json")
    source = (ROOT / "catalog.json").read_bytes().replace(b"\r\n", b"\n")
    manifest = {
        "format_version": 1,
        "catalog": {
            "path": "../../catalog.json",
            "version": seed["version"],
            "sha256_lf": hashlib.sha256(source).hexdigest(),
        },
        "cases": {},
    }
    files = {}
    for key, operation, data in cases():
        if not re.fullmatch(r"[a-z][a-z0-9_]*", key) or key == "manifest" or key in manifest["cases"]:
            raise ValueError(f"Invalid or repeated fixture ID {key!r}")
        manifest["cases"][key] = operation
        inputs = exact(data)
        expected = evaluate(operation, inputs, seed)
        files[f"{key}.json"] = encode({"input": inputs, "expected": expected})
    files["manifest.json"] = encode(manifest)
    return files


def differences(directory, files):
    """Read-only byte check, including removed cases and line endings."""
    for item in sorted(directory.glob("*.json")):
        if item.name not in files:
            yield f"Unexpected fixture {item.name}"
    for name, expected in sorted(files.items()):
        path = directory / name
        if not path.exists():
            yield f"Missing fixture {name}"
            continue
        saved = path.read_bytes()
        if saved != expected:
            diff = unified_diff(
                saved.decode("utf-8", errors="replace").splitlines(keepends=True),
                expected.decode("ascii").splitlines(keepends=True),
                fromfile=name,
                tofile=f"generated/{name}",
                n=2,
            )
            yield f"Stale fixture {name}\n" + "".join(islice(diff, 30))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check", action="store_true", help="Report differences without writing (default)"
    )
    mode.add_argument("--write", action="store_true", help="Regenerate the known cases for review")
    args = parser.parse_args()
    files = generate()
    if args.write:
        FIXTURES.mkdir(parents=True, exist_ok=True)
        for name, data in files.items():
            (FIXTURES / name).write_bytes(data)
    issues = list(differences(FIXTURES, files))
    if issues:
        print("\n".join(issues))
        return 1
    print(f"Verified {len(files) - 1} fixtures and catalog {read('catalog.json')['version']}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
