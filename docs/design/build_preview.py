"""Offline demo data for Tuesday and weekly target previews, using only the fictional fixture."""

import base64
import json
import sys
from itertools import product
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "reference" / "python"))
from energy import calendar
from meal_engine import allocate, coefficients, day_options, read, rounded
from meal_schedule import clock, meal_schedule


def tuesday(catalog, menu, target, person, refeed, feast):
    if not target:
        return {"status": "fast"}
    bands, _ = day_options(
        catalog, menu, target, person["protein"] * 1000, person["fiber"] * 1000, refeed, feast
    )
    if not bands[1]:
        return {"status": "review"}
    best = min((bands[0] or bands[1]).values(), key=lambda pick: pick.score)
    meals = [{"kcal": 0, "items": {}} for _ in menu]
    for slot, key, qty in best.quantities:
        food = catalog["ingredients"][key]
        meals[slot]["kcal"] += qty * coefficients(food)[0]
        label = food["name"]
        meals[slot]["items"][label] = f"{float(qty):g} {food['unit']}"
    # Reconcile displayed meal totals to the rounded daily energy.
    kcal = [int(meal["kcal"]) for meal in meals]
    order = sorted(range(len(meals)), key=lambda i: kcal[i] - meals[i]["kcal"])
    for i in order[: best.kcal - sum(kcal)]:
        kcal[i] += 1
    for meal, value in zip(meals, kcal):
        meal["kcal"] = value
    return {
        "status": "strict" if bands[0] else "approximate",
        "meals": meals,
        "kcal": best.kcal,
        "protein": rounded(best.protein, 1000),
        "fiber": rounded(best.fiber, 1000),
    }


def data():
    catalog, week = read("catalog.json"), read("example_week.json")
    previews = {}
    for name, member in week["members"].items():
        schedules, details = {}, {}
        for fast, feast, refeed in product(range(-1, 7), range(-1, 7), range(7)):
            active = [v for v in (fast, feast, refeed) if v >= 0]
            if len(active) != len(set(active)):
                continue
            person = {
                **member,
                "fast": None if fast < 0 else fast,
                "feast": None if feast < 0 else feast,
                "refeed": refeed,
            }
            targets = allocate(person)
            code = f"{targets[2]}-{int(refeed == 2)}-{int(feast == 2)}"
            if code not in details:
                details[code] = tuesday(
                    catalog, week["menu"][2], targets[2], person, refeed == 2, feast == 2
                )
            schedules[f"{fast},{feast},{refeed}"] = [targets, code]
        previews[name] = {
            "schedules": schedules,
            "details": details,
            "initial": {
                "fast": member["fast"] if member["fast"] is not None else -1,
                "feast": member["feast"] if member["feast"] is not None else -1,
                "refeed": member.get("refeed", 2),
                "daily_18_6": member["daily_18_6"],
                "window_start": member["window_start"],
            },
        }
    # The daily switch changes times, never the key used to look up portions.
    windows = {}
    dates = calendar(week)
    for offset in range(0, 18 * 60 + 1, 30):
        start = clock(offset)
        person = {"daily_18_6": True, "window_start": start}
        daily = meal_schedule(person, dates, week["time_zone"])
        windows[start] = {
            "end": daily["window"][1],
            "times": daily["meal_times"][0],
            "gaps": [
                meal_schedule({**person, "fast": day}, dates, week["time_zone"])["fast_interval"][
                    "minutes"
                ]
                for day in range(7)
            ],
        }
    return (
        "const previews="
        + json.dumps(previews, separators=(",", ":"))
        + ";const windows="
        + json.dumps(windows, separators=(",", ":"))
        + ";"
    )


def build():
    html = (HERE / "source.html").read_text(encoding="utf-8")
    css = (HERE / "styles.css").read_text(encoding="utf-8")
    app = (HERE / "app.js").read_text(encoding="utf-8")
    html = html.replace("/* STYLES */", css).replace("// PREVIEW", data()).replace("// INTERACTION", app)
    for path in (HERE / "assets").iterdir():
        if path.suffix in {".woff2", ".png"}:
            mime = "font/woff2" if path.suffix == ".woff2" else "image/png"
            uri = "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode()
            html = html.replace("assets/" + path.name, uri)
    licenses = "\n\n".join(
        p.read_text(encoding="utf-8") for p in sorted((HERE / "assets").glob("*OFL.txt"))
    )
    html = html.replace(
        "</body>", '<script type="text/plain" id="font-licenses">' + licenses + "</script></body>"
    )
    (HERE / "meal-tally.html").write_text(html, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
