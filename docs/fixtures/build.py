"""Print a one-page Cove walkthrough of the versioned household examples."""

import json
from collections import Counter
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
FIXTURES = HERE.parents[1] / "reference" / "python" / "tests" / "fixtures"
INK, SEA, SKY, SUN = "#052C47", "#005A81", "#117B97", "#F9D681"
LIGHT, MUTED, LINE, WHITE = "#EFF7FB", "#416479", "#C4D5DF", "#FFFFFF"


def build():
    manifest = json.loads((FIXTURES / "manifest.json").read_bytes())
    examples = {
        key: json.loads((FIXTURES / f"{key}.json").read_bytes())["expected"] for key in manifest["cases"]
    }
    counts = Counter(manifest["cases"].values())
    base = examples["menu_1"]["plans"]
    gap = base["A"]["schedule"]["fast_interval"]["minutes"] // 60
    c = Canvas(str(HERE / "household-checks.pdf"), pagesize=(612, 792), invariant=1)
    c.setTitle("Meal Tally | What should change when dinner changes?")
    c.setAuthor("Meal Tally")

    def block(x, y, w, h, color, r=0):
        c.setFillColor(HexColor(color))
        c.roundRect(x, 792 - y - h, w, h, r, fill=1, stroke=0)

    def text(x, y, s, size=10, bold=False, color=INK, right=False):
        face = "Helvetica-Bold" if bold else "Helvetica"
        width = c.stringWidth(s, face, size)
        left = x - width if right else x
        if left < 30 or left + width > 582:
            raise ValueError(f"Outside page margins  {s}")
        c.setFillColor(HexColor(color))
        c.setFont(face, size)
        (c.drawRightString if right else c.drawString)(x, 792 - y, s)

    block(0, 0, 612, 113, SEA)
    block(33, 24, 10, 10, SUN, 5)
    text(51, 33, "MEAL TALLY     /     HOUSEHOLD CHECKS", 10, True, WHITE)
    text(579, 33, "MILESTONE 1D", 10, True, WHITE, True)
    text(32, 70, "What changes when dinner changes?", 26, True, WHITE)
    text(
        33,
        94,
        "Four versions of one week for two adults. Each version keeps both weekly calorie totals.",
        11,
        False,
        WHITE,
    )

    text(32, 146, "One menu, two schedules", 16, True)
    text(
        32,
        167,
        "Both adults eat between noon and 6 PM. Only A fasts on Monday. Both have a Saturday feast.",
        10.5,
        False,
        MUTED,
    )
    block(32, 183, 548, 91, LIGHT, 9)
    block(155, 189, 53, 79, SUN, 6)
    for i, day in enumerate(["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]):
        x = 143 + 57 * i
        text(x, 206, day, 9, True, INK if i == 1 else MUTED, True)
        for j, member in enumerate("AB"):
            kcal = base[member]["targets"][i]
            text(x, 231 + j * 25, f"{kcal:,}" if kcal else "Fast", 11, True, INK, True)
    text(565, 206, "WEEK / KCAL", 9, True, MUTED, True)
    for j, member in enumerate("AB"):
        text(45, 231 + j * 25, f"Adult {member}", 10, True, SEA)
        text(565, 231 + j * 25, f"{base[member]['weekly_kcal']:,}", 12, True, SEA, True)
    text(
        32,
        296,
        f"A has a {gap}-hour gap from Sunday at 6 PM to Tuesday at noon. B still gets Monday's sirloin dinner.",
        10.5,
    )

    text(32, 334, "Wednesday dinner and the week's shopping", 16, True)
    text(
        32,
        355,
        "The bars show how much raw chicken to buy for the entire week, including package rounding.",
        10.5,
        False,
        MUTED,
    )
    text(32, 383, "HOUSEHOLD CHOICE", 9, True, MUTED)
    text(293, 383, "PREP BAGS", 9, True, MUTED, True)
    text(320, 383, "CHICKEN TO BUY", 9, True, MUTED)
    rows = [
        ("menu_1", "Both eat salmon at 5:30 PM"),
        ("late_dinner", "B moves dinner to 8 PM all week"),
        ("swap_independent", "Only B switches to Greek chicken"),
        ("swap_household", "Both switch to Greek chicken"),
    ]
    for i, (key, label) in enumerate(rows):
        y = 407 + i * 30
        week = examples[key]
        if any(week["plans"][m]["weekly_kcal"] != base[m]["weekly_kcal"] for m in "AB"):
            raise ValueError("Review the weekly totals")
        buy = week["groceries"]["chicken"]["buy"]
        text(32, y, label, 10.5, i == 3)
        text(293, y, str(len(week["bags"])), 11, True, INK, True)
        block(320, y - 11, buy * 2.9, 12, SEA if i == 3 else SKY, 3)
        text(579, y, f"{buy} oz", 11, True, SEA, True)
    text(
        32,
        525,
        "B turns off daily 18:6 for the later dinners. Separate serving times or independent menus split the bags.",
        10,
        False,
        MUTED,
    )

    block(32, 547, 548, 111, LIGHT, 9)
    text(46, 569, "A WEEK THAT NEEDS REVIEW", 9, True, SEA)
    text(46, 593, "A single calorie can cross the weekly limit", 15, True)
    limit = examples["weekly_limit"]["plans"]["A"]
    allowed = limit["delta_kcal"]
    budget = limit["energy"]["budget"]
    text(
        46,
        614,
        f"In a synthetic test, the weekly budget is {budget:,} kcal. The 2.5% allowance is {allowed} kcal.",
        10.5,
    )
    text(
        46,
        633,
        f"At +{allowed} the week needs explicit acceptance. At +{allowed + 1} it fails, even though every day fits.",
        10.5,
    )

    text(32, 692, f"{len(examples)} examples for the web pilot", 15, True)
    text(
        32,
        716,
        f"{counts['solve']} household weeks      /      {counts['preview']} target previews      /      {counts['calibrate']} intake histories",
        11,
        True,
        SEA,
    )
    block(32, 732, 548, 1, LINE)
    text(
        32,
        751,
        "Fictional profiles and illustrative package sizes. The app must reproduce the saved results exactly.",
        9.5,
        False,
        MUTED,
    )
    text(
        32,
        766,
        f"Fixture format {manifest['format_version']}     /     Catalog {manifest['catalog']['version']}     /     Meal Tally",
        9,
        True,
        MUTED,
    )
    c.save()


if __name__ == "__main__":
    build()
