"""Print the same three menus, shopping lists and base servings as the offline library."""

from collections import defaultdict

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

INK, SEA, SKY, PAPER, SUN, MUTED, LINE = (
    "#052C47",
    "#005A81",
    "#93DDF1",
    "#F2F8FB",
    "#F9D681",
    "#416479",
    "#D6E6ED",
)
WHITE = "#FFFFFF"
BOLD = "Helvetica-Bold"
REG = "Helvetica"
DAYS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
SLOTS = ("First meal", "Snack", "Dinner")
WEEKS = ("Original menu", "Pasta and mezze", "Bulgur and citrus")


def guide(data, path):
    c = Canvas(str(path), pagesize=(612, 792), invariant=1)
    c.setTitle("Meal Tally | 48 meals for two")
    c.setAuthor("Meal Tally")
    foods = data["foods"]
    meals = sorted(data["meals"], key=lambda m: (m["tier"], m["name"].lower()))
    index = {m["key"]: i for i, m in enumerate(meals)}

    def rect(x, y, w, h, color, r=0):
        c.setFillColor(HexColor(color))
        c.roundRect(x, 792 - y - h, w, h, r, fill=1, stroke=0)

    def text(x, y, line, size=10, font=REG, color=INK, right=False, width=None):
        if width:
            size = min(size, size * width / max(1, c.stringWidth(line, font, size)))
        c.setFont(font, size)
        c.setFillColor(HexColor(color))
        (c.drawRightString if right else c.drawString)(x, 792 - y, line)

    def paragraph(x, y, body, width, size, height, limit, color=INK):
        while size >= 8.5:
            lines = simpleSplit(body, REG, size, width)
            if len(lines) <= limit:
                break
            size -= 0.25
        else:
            raise ValueError(f"Text does not fit on page {c.getPageNumber()}: {body}")
        for j, line in enumerate(lines):
            text(x, y + height * j, line, size, REG, color)

    def header(title, note):
        rect(0, 0, 612, 97, SEA)
        c.setLineWidth(0.6)
        c.setStrokeColor(HexColor("#3784A7"))
        for i in range(9):
            c.bezier(375, 700 + i * 4, 478, 775 + i * 3, 521, 626 + i * 6, 644, 742 + i * 4)
        c.setFillColor(HexColor(SUN))
        c.circle(38, 766, 5, fill=1, stroke=0)
        text(50, 30, "MEAL TALLY     /     COOK ONCE, PORTION DIFFERENTLY", 9, BOLD, WHITE)
        text(33, 65, title, 25, BOLD, WHITE, width=540)
        text(34, 84, note, 10, REG, WHITE, width=540)
        rect(33, 744, 546, 0.7, LINE)
        text(33, 763, "MEAL TALLY     /     MEDITERRANEAN LIBRARY", 8.3, BOLD, MUTED)
        text(579, 763, f"{c.getPageNumber():02}    /    14", 9, BOLD, SEA, True)

    def label(key):
        return {"yogurt": "Nonfat Greek yogurt", "cottage": "2% cottage cheese"}.get(
            key, foods[key]["name"]
        )

    def unit(key, q):
        u = foods[key]["unit"]
        if u == "each":
            return f"{q:g}"
        if u == "slice" and q != 1:
            u = "slices"
        return f"{q:g} {u}"

    for i, w in enumerate(data["weeks"]):
        c.bookmarkPage(f"week{i}")
        c.addOutlineEntry(f"Week {i + 1} / {WEEKS[i]}", f"week{i}")
        header(
            f"Week {i + 1}   /   {WEEKS[i]}",
            "Each meal number links to its base serving on pages 7–14. Use the library for portions by person.",
        )
        rect(33, 115, 546, 56, PAPER, 9)
        for x, n, sub in (
            (46, f"{w['total']['A']:,} kcal", "A   /   6 eating days"),
            (195, f"{w['total']['B']:,} kcal", "B   /   7 eating days"),
            (348, str(len(w["shop"])), "Shopping items"),
            (483, str(w["bags"]), "Raw bags"),
        ):
            text(x, 139, n, 16, BOLD, SEA)
            text(x, 158, sub, 9, REG, MUTED)
        rect(33, 187, 546, 25, SEA, 5)
        for x, title in zip((42, 113, 270, 418), ("Day", *SLOTS)):
            text(x, 203, title.upper(), 9, BOLD, WHITE)
        for d, row in enumerate(w["menu"]):
            top = 212 + 57 * d
            if not d % 2:
                rect(33, top, 546, 57, PAPER)
            text(42, top + 23, DAYS[d], 10, BOLD)
            text(42, top + 38, {1: "B only", 2: "Refeed", 6: "Feast"}.get(d, "Both"), 9, REG, MUTED)
            for x, k in zip((113, 270, 418), row):
                j = index[k]
                text(x, top + 16, f"{j + 1:02}", 8.6, BOLD, SEA)
                paragraph(x, top + 30, meals[j]["name"], 139, 10.4, 12, 2)
                c.linkAbsolute("", f"meal{j}", (x, 792 - top - 55, x + 139, 792 - top - 1), thickness=0)
        text(33, 638, "How to use this week", 15, BOLD)
        paragraph(
            33,
            658,
            "The two fictional profiles use weekly targets of 11,900 and 15,400 kcal. Only B eats on Monday. The next page covers the whole household. All three weeks use the same targets and different dinners.",
            539,
            10.5,
            14,
            3,
            MUTED,
        )
        paragraph(
            33,
            708,
            "The meal cards give one base serving. The weekly totals use scaled portions. Open Three weeks in the offline library to see the amounts for each person.",
            539,
            10.5,
            14,
            2,
            MUTED,
        )
        c.showPage()

        header(
            f"Week {i + 1}   /   Shopping list",
            "Need includes rounded bags. Buy includes example pack rounding. Allow for produce trim.",
        )
        groups = defaultdict(list)
        for k in w["shop"]:
            groups[foods[k]["aisle"]].append(k)
        # Keep aisles together. Pick the split with the shortest longer column.
        items = sorted(groups)

        def lines(group, groups=groups):
            return sum(len(groups[g]) + 1.7 for g in group)

        left = min(
            ([g for j, g in enumerate(items) if mask & (1 << j)] for mask in range(1 << len(items))),
            key=lambda a: abs(lines(a) - lines(items) / 2),
        )
        cols = [left, [g for g in items if g not in left]]
        step = min(21, 522 / max(lines(col) for col in cols))
        for x, col in zip([33, 315], cols):
            y = 117
            for aisle in col:
                rect(x, y, 264, 21, PAPER, 4)
                text(x + 6, y + 14, aisle.upper(), 9, BOLD, SEA)
                text(x + 195, y + 14, "NEED", 8, BOLD, MUTED, True)
                text(x + 258, y + 14, "BUY", 8, BOLD, MUTED, True)
                y += 23
                for k in sorted(groups[aisle], key=label):
                    need, buy = w["shop"][k]
                    c.setLineWidth(0.6)
                    c.setStrokeColor(HexColor(MUTED))
                    c.rect(x + 4, 792 - y - 13, 7, 7, fill=0)
                    text(x + 17, y + 13, label(k), 9.4, REG, INK, width=122)
                    text(x + 195, y + 13, unit(k, need), 9.3, REG, MUTED, True, width=55)
                    text(x + 258, y + 13, unit(k, buy), 9.5, BOLD, INK, True, width=61)
                    y += step
                y += 6
            if y > 658:
                raise ValueError("Shopping column too tall")
        paragraph(
            33,
            673,
            "Meat, salmon and shrimp use raw ounces. Tuna is drained weight. Grains, pasta and pulses use cooked weights, except dry oats. Count bananas, pitas and eggs by piece. For fish labeled to stay frozen until use, remove the vacuum packaging before refrigerator thawing (FDA Food Code §3-501.13 E).",
            543,
            10,
            14,
            4,
            MUTED,
        )
        c.showPage()

    for i, meal in enumerate(meals):
        if i % 6 == 0:
            c.bookmarkPage(f"group{i}")
            c.addOutlineEntry(f"Meals {i + 1:02}–{i + 6:02}", f"group{i}")
            header(
                f"Base servings   /   {i + 1:02}–{i + 6:02}",
                "One serving per card. Meat, seafood, grains, pasta and pulses are cooked, except drained tuna and dry oats.",
            )
        c.bookmarkPage(f"meal{i}")
        x = 33 + (i % 2) * 278
        y = 113 + (i % 6 // 2) * 204
        rect(x, y, 268, 194, PAPER, 9)
        text(
            x + 12,
            y + 19,
            f"{i + 1:02}   /   {SLOTS[meal['slot']].upper()}    {meal['tier']}",
            9,
            BOLD,
            SEA,
        )
        text(x + 12, y + 41, meal["name"], 14, BOLD, INK, width=244)
        text(
            x + 12,
            y + 59,
            f"{meal['kcal']} kcal     /     {meal['protein']:.1f} g protein     /     {meal['fiber']:.1f} g fiber",
            9.5,
            BOLD,
            SEA,
        )
        ingredients = "   ·   ".join(f"{label(k)} {unit(k, q)}" for k, q in meal["base"].items())
        paragraph(x + 12, y + 78, ingredients, 244, 9.8, 11.6, 5)
        rect(x + 12, y + 133, 244, 0.7, LINE)
        paragraph(x + 12, y + 149, meal["serving"], 244, 9.5, 11.6, 4, MUTED)
        if i % 6 == 5:
            text(
                33,
                731,
                "USDA FoodData Central   /   SR Legacy estimates. Check product labels and restrictions before using a meal.",
                9,
                REG,
                MUTED,
            )
            c.showPage()
    c.save()
