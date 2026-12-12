"""Print one reproducible example from the two fictional profiles in the 1B fixture."""

import sys
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "reference" / "python"))
from meal_engine import DAYS, read, solve

SEA, INK, SKY, LIGHT = "#005A81", "#052C47", "#93DDF1", "#EFF7FB"
GOLD, MUTED, WHITE = "#F9D681", "#416479", "#FFFFFF"


def build():
    week = read("personalized_week.json")
    people = week["members"]
    result = solve(read("catalog.json"), week)
    plans = result["plans"]
    if result["status"] != "optimal" or any(p["warnings"] for p in plans.values()):
        raise ValueError("Review changed assumptions before regenerating the fictional example")
    c = Canvas(str(HERE / "energy-preview.pdf"), pagesize=(612, 792), invariant=1)
    c.setTitle("Meal Tally | One menu, two energy budgets")
    c.setAuthor("Meal Tally")

    def rect(x, y, width, height, color, r=0):
        c.setFillColor(HexColor(color))
        c.roundRect(x, 792 - y - height, width, height, r, fill=1, stroke=0)

    def text(x, y, s, size=10, bold=False, color=INK, right=False):
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        c.setFillColor(HexColor(color))
        (c.drawRightString if right else c.drawString)(x, 792 - y, s)

    rect(0, 0, 612, 108, SEA)
    rect(33, 23, 10, 10, GOLD, 5)
    text(51, 32, "MEAL TALLY     /     ENERGY PREVIEW", 10, True, WHITE)
    text(579, 32, "01B     /     FICTIONAL HOUSEHOLD", 9, True, SKY, True)
    text(32, 68, "One menu, two energy budgets", 26, True, WHITE)
    dates = plans["A"]["dates"]
    text(
        33,
        91,
        f"{dates[0]}   to   {dates[-1]}     /     Original menu with new example profiles",
        11,
        False,
        WHITE,
    )
    for x, name in [(32, "A"), (312, "B")]:
        p, profile = plans[name], people[name]
        bio = profile["biometrics"]
        e = p["energy"]
        rect(x, 125, 268, 188, LIGHT, 10)
        goal = (
            f"{profile['average']:,} kcal daily average"
            if e.goal_mode == "manual_average"
            else f"{float(profile['loss_lb_per_week']):g} lb/week loss goal"
        )
        body = (
            f"{bio['weight_lb']} lb   /   {bio['height_in']} in"
            if "weight_lb" in bio
            else f"{bio['weight_kg']} kg   /   {bio['height_cm']} cm"
        )
        text(x + 14, 146, f"ADULT {name}    /    {goal.upper()}", 9.5, True, SEA)
        text(x + 14, 173, f"{e.budget:,} kcal per week", 19, True)
        text(
            x + 14,
            192,
            f"Age {bio['age']}   /   {bio['equation']} equation   /   {body}",
            10,
            False,
            MUTED,
        )
        rows = [
            ("Resting estimate", f"{float(e.bmr):,.2f} kcal/day"),
            (f"Daily expenditure   × {float(bio['activity']):g}", f"{float(e.tdee):,.2f} kcal/day"),
            ("Weekly average", f"{float(e.average):,.2f} kcal/day"),
            ("Eating-day protein floor", f"{p['floors'][0] / 1000:g} g"),
            ("Eating-day fiber floor", f"{p['floors'][1] / 1000:g} g"),
        ]
        for j, (k, v) in enumerate(rows):
            text(x + 14, 217 + 20 * j, k, 10, False, MUTED)
            text(x + 254, 217 + 20 * j, v, 10, True, INK, True)
    text(32, 346, "Daily calorie targets and planned portions", 16, True)
    text(
        33,
        366,
        "The bars share a scale. Planned calories come from the measured portions in the original menu.",
        10,
        False,
        MUTED,
    )
    rect(32, 380, 548, 26, SEA, 5)
    for x, label in [(42, "DAY"), (154, "ADULT A"), (373, "ADULT B")]:
        text(x, 397, label, 9, True, WHITE)
    for x in (352, 568):
        text(x, 397, "TARGET   /   PLANNED", 8.3, True, WHITE, True)
    maximum = max(max(p["targets"]) for p in plans.values())
    for i, day in enumerate(DAYS):
        y = 407 + i * 29
        if i % 2 == 0:
            rect(32, y, 548, 29, LIGHT)
        text(42, y + 18, day, 10.5, True)
        for x, name in [(154, "A"), (373, "B")]:
            p = plans[name]
            target = p["targets"][i]
            if not target:
                text(x, y + 18, "Scheduled fast", 10, False, MUTED)
            else:
                rect(x, y + 10, 103 * target / maximum, 9, SEA if name == "A" else "#247F96", 4)
            text(x + 195, y + 18, f"{target:,}   /   {p['days'][i].kcal:,}", 10, True, INK, True)
    rect(32, 611, 548, 29, INK, 5)
    text(42, 630, "Total kcal", 10, True, WHITE)
    for x, name in [(349, "A"), (568, "B")]:
        p = plans[name]
        text(
            x,
            630,
            f"{sum(p['targets']):,}   /   {sum(d.kcal for d in p['days']):,}",
            10,
            True,
            WHITE,
            True,
        )
    text(32, 669, "What changed during the week", 14, True)
    text(
        32,
        688,
        "Only B eats on Monday. Tuesday is the refeed day for both adults. Each Saturday feast has its own cap.",
        10.5,
    )
    text(
        32,
        705,
        "A’s average includes all seven days. B’s weekly budget rounds once, after applying the selected loss goal.",
        10.5,
    )
    text(
        32,
        722,
        "Both meet the protein and fiber floors on every eating day. No product review flags were triggered.",
        10.5,
    )
    rect(32, 740, 548, 1, "#D6E6ED")
    text(
        32,
        758,
        "Illustrative estimates only. The loss calculation is approximate. These values are not personal recommendations.",
        9,
        False,
        MUTED,
    )
    text(32, 774, "Mifflin–St Jeor resting estimate", 9, True, SEA)
    c.linkURL("https://pubmed.ncbi.nlm.nih.gov/2305711/", (32, 14, 177, 28), thickness=0)
    text(201, 774, "NIDDK on the limits of weight predictions", 9, True, SEA)
    c.linkURL(
        "https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/nih-body-weight-planner",
        (201, 14, 405, 28),
        thickness=0,
    )
    c.showPage()
    c.save()


if __name__ == "__main__":
    build()
