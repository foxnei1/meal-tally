"""Print the Cove one-page review from validated stress-test outputs."""

import csv
from collections import Counter
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
SEA, INK, BLUE = "#005A81", "#052C47", "#117B97"
SUN, LIGHT, MUTED, WHITE = "#F9D681", "#EFF7FB", "#416479", "#FFFFFF"
NO_FIT = "#C4D5DF"
STATUS = ("optimal", "approximate", "infeasible")


def load(name):
    with (HERE / name).open(encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


def build():
    coverage = load("coverage.csv")
    weeks = load("weeks.csv")
    count = Counter(r["status"] for r in coverage)
    reasons = Counter(r["reason"] for r in coverage if r["reason"])
    placements = Counter(r["after_swap"] for r in weeks if r["after_swap"])
    example = next(w for w in weeks if w["case"] == "P022" and w["menu"] == "1")
    if (example["before"], example["after"], example["after_swap"]) != (
        "brunch",
        "orange_chia",
        "optimal",
    ):
        raise ValueError("Review the Saturday example against the new results")
    c = Canvas(str(HERE / "stress-summary.pdf"), pagesize=(612, 792), invariant=1)
    c.setTitle("Meal Tally | How far do 48 meals go?")
    c.setAuthor("Meal Tally")

    def block(x, y, w, h, color, r=0):
        c.setFillColor(HexColor(color))
        c.roundRect(x, 792 - y - h, w, h, r, fill=1, stroke=0)

    def text(x, y, s, size=10, bold=False, color=INK, right=False):
        face = "Helvetica-Bold" if bold else "Helvetica"
        left = x - c.stringWidth(s, face, size) if right else x
        if left < 30 or left + c.stringWidth(s, face, size) > 583:
            raise ValueError(f"Line outside margin: {s}")
        c.setFillColor(HexColor(color))
        c.setFont(face, size)
        (c.drawRightString if right else c.drawString)(x, 792 - y, s)

    block(0, 0, 612, 109, SEA)
    block(33, 24, 10, 10, SUN, 5)
    text(51, 33, "MEAL TALLY     /     STRESS TEST", 10, True, WHITE)
    text(579, 33, "MILESTONE 1C", 10, True, WHITE, True)
    text(32, 69, "How far do 48 meals go?", 27, True, WHITE)
    text(
        33,
        92,
        "120 solo profiles and 30 pairs   /   Three weekly menus   /   450 initial trials",
        11,
        False,
        WHITE,
    )
    for j, (key, caption) in enumerate(zip(STATUS, ["Strict fit", "Needs review", "No feasible week"])):
        x = 32 + j * 185
        block(x, 126, 177, 64, LIGHT, 9)
        text(x + 12, 156, str(count[key]), 23, True, SEA)
        text(x + 12, 177, caption, 11, True)
    text(32, 220, "Households with a workable week", 16, True)
    text(
        32,
        239,
        "Each row counts the same 150 households once. The search keeps individual targets and schedules fixed.",
        10.5,
        False,
        MUTED,
    )
    for x, color, caption in [(430, BLUE, "Strict"), (497, SUN, "Review"), (564, NO_FIT, "No fit")]:
        block(x - c.stringWidth(caption, "Helvetica-Bold", 9) - 14, 254, 9, 9, color, 2)
        text(x, 263, caption, 9, True, MUTED, True)
    for j, (field, label) in enumerate(
        [
            ("fixed", "Three preset menus"),
            ("up_to_one_swap", "Try one meal swap"),
            ("status", "Use the full library"),
        ]
    ):
        y = 275 + j * 31
        text(32, y + 14, label, 10.5, True)
        x = 166
        values = Counter(r[field] for r in coverage)
        for key, color in zip(STATUS, [BLUE, SUN, NO_FIT]):
            w = 217 * values[key] / len(coverage)
            block(x, y + 3, w, 14, color)
            x += w
        for idx, key in enumerate(STATUS):
            text(430 + idx * 67, y + 14, str(values[key]), 11, True, INK, True)
    text(
        32,
        384,
        "The swap test revisits weeks blocked on one day. The full search allows repeated meals and multiple edits.",
        10,
        False,
        MUTED,
    )
    block(32, 402, 548, 156, LIGHT, 10)
    text(46, 423, "PAIR P022     /     SATURDAY", 9, True, SEA)
    text(46, 447, "One feast day, two different targets", 15, True)
    text(
        46,
        468,
        "Only B selected a Saturday feast. The smallest available portions totaled 2,135 kcal for A.",
        10.5,
    )
    text(
        46,
        485,
        "Switching the egg plate to orange pistachio muesli let both keep the sirloin and chickpea dinner.",
        10.5,
    )
    for j, (member, target, actual) in enumerate([("A", "1,848", "1,850"), ("B", "2,924", "2,920")]):
        x = 46 + 267 * j
        text(x, 512, f"ADULT {member}", 9, True, SEA)
        text(x, 536, f"{target} target   /   {actual} planned kcal", 11, True)
    text(32, 589, "Where the library ran out of options", 16, True)
    for j, (key, desc) in enumerate(
        [
            ("above_library_max", "A day exceeded the largest available portions."),
            ("below_library_min", "A day fell below the smallest available portions."),
            ("shared_range", "The two adults needed portions too far apart for a shared menu."),
            ("no_compatible_triple", "The only combination in calorie range missed a nutrient minimum."),
        ]
    ):
        y = 615 + 22 * j
        text(54, y, str(reasons[key]), 12, True, SEA, True)
        text(69, y, desc, 10.8)
    block(32, 697, 548, 1, NO_FIT)
    text(
        32,
        719,
        f"Of {sum(placements.values())} weeks blocked on one day, a swap gave {placements['optimal']} strict fits and {placements['approximate']} more within review limits.",
        10.5,
        True,
    )
    text(
        32,
        742,
        "Fictional stress cases include deliberately extreme pairings. Counts do not estimate real-world success rates.",
        9.5,
        False,
        MUTED,
    )
    text(
        32,
        758,
        "Review results require explicit acceptance. Separate energy warnings can still apply to a strict fit.",
        9.5,
        False,
        MUTED,
    )
    c.showPage()
    c.save()


if __name__ == "__main__":
    build()
