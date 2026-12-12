"""Build a six-page US Letter walkthrough for the two-person acceptance week."""

import csv
from collections import defaultdict
from copy import deepcopy
from math import gcd
from pathlib import Path

from meal_engine import DAYS, SLOTS, read, solve

GREEN, INK, GRAY = "#14583F", "#162F29", "#445D55"
LIGHT, TINT, PALE, RUST = "#CCDAD2", "#EBF3EC", "#F6F8F5", "#9B4126"
REG, BOLD, TITLE = "Helvetica", "Helvetica-Bold", "Times-Bold"
OUTPUT = Path(__file__).resolve().parents[2] / "docs" / "milestone-0"


def n(value):
    return f"{float(value):g}"


def measure(value, unit):
    return n(value) if unit == "each" else f"{n(value)} {unit}"


def name(key, food):
    return {"cottage": "2% cottage cheese", "yogurt": "Nonfat Greek yogurt"}.get(key, food["name"])


def swap_week(catalog, week):
    alternative = deepcopy(week)
    alternative["menu"][3][2] = "greek"
    return solve(catalog, alternative)


class Packet:
    def __init__(self, path, catalog, week, result):
        # Keep ledger exports usable with only the standard library.
        from reportlab.lib.colors import HexColor
        from reportlab.pdfgen.canvas import Canvas

        self.color = HexColor
        self.c = Canvas(str(path), pagesize=(612, 792), invariant=1)
        self.c.setTitle("Meal Tally | A week for two")
        self.c.setAuthor("Meal Tally")
        self.food = catalog["ingredients"]
        self.meals = catalog["meals"]
        self.week = week
        self.run = result
        self.plans = result["plans"]

    def text(self, x, y, s, size=10, font=REG, color=INK, align="left", width=None):
        c = self.c
        if width:
            size = min(size, size * width / max(1, c.stringWidth(s, font, size)))
        c.setFillColor(self.color(color))
        c.setFont(font, size)
        {"left": c.drawString, "right": c.drawRightString, "center": c.drawCentredString}[align](
            x, 792 - y, s
        )

    def rect(self, x, y, w, h, fill):
        self.c.setFillColor(self.color(fill))
        self.c.rect(x, 792 - y - h, w, h, stroke=0, fill=1)

    def rule(self, x, y, x2, color=LIGHT, weight=0.6):
        self.c.setLineWidth(weight)
        self.c.setStrokeColor(self.color(color))
        self.c.line(x, 792 - y, x2, 792 - y)

    def page(self, page, title, caption):
        t = self.text
        self.rect(34, 24, 10, 10, GREEN)
        self.rect(47, 24, 4, 10, RUST)
        t(58, 33, "MEAL TALLY", 10, BOLD, GREEN)
        t(578, 33, "SAMPLE HOUSEHOLD     /     MILESTONE 0", 8, BOLD, GRAY, "right")
        self.rule(34, 45, 578, GREEN, 1.1)
        t(34, 79, title, 28, TITLE)
        t(34, 98, caption, 10, REG, GRAY, width=544)
        self.rule(34, 750, 578)
        t(34, 766, "FICTIONAL PROFILES    /    For portion and shopping review only", 8, BOLD, GRAY)
        t(578, 766, f"{page:02}    /    06", 9, BOLD, GREEN, "right")

    def overview(self):
        t = self.text
        self.page(
            1,
            "A week for two",
            "One shared menu, six dinners together and a solo Monday for B. Start with the dinner portions on pages 2–3.",
        )
        for x, member in ((34, "A"), (312, "B")):
            p = self.plans[member]
            kcal = sum(d.kcal for d in p["days"])
            self.rect(x, 119, 266, 98, TINT)
            t(
                x + 14,
                140,
                f"ADULT {member}    /    {sum(bool(d.kcal) for d in p['days'])} EATING DAYS",
                9,
                BOLD,
                GREEN,
            )
            t(x + 14, 171, f"{kcal:,} kcal", 23, TITLE)
            t(x + 14, 191, f"Daily average  {sum(p['targets']) / 7:,.0f} kcal", 10, BOLD)
            t(
                x + 14,
                206,
                f"Eating-day floors   {p['floors'][0] // 1000} g protein   /   {p['floors'][1] // 1000} g fiber",
                9,
                REG,
                GRAY,
            )
        t(34, 246, "Seven days at a glance", 17, TITLE)
        t(578, 245, "kcal   /   protein g   /   fiber g", 9, BOLD, GRAY, "right")
        self.rect(34, 259, 544, 21, GREEN)
        for x, label in ((44, "DAY"), (124, "MENU"), (366, "ADULT A"), (476, "ADULT B")):
            t(x, 273, label, 8, BOLD, "#FFFFFF")
        for i, day in enumerate(DAYS):
            top = 280 + 48 * i
            if i % 2 == 0:
                self.rect(34, top, 544, 48, PALE)
            t(44, top + 19, day, 10, BOLD)
            t(
                44,
                top + 33,
                {1: "B only", 2: "Refeed", 6: "Feast"}.get(i, "Standard"),
                9,
                REG,
                RUST if i in (1, 2, 6) else GRAY,
            )
            a, b, d = [self.meals[key]["name"] for key in self.week["menu"][i]]
            t(124, top + 19, d, 11, BOLD, GREEN)
            t(124, top + 34, a + "   /   " + b, 9, REG, GRAY, width=228)
            for x, member in ((366, "A"), (476, "B")):
                choice = self.plans[member]["days"][i]
                label = (
                    f"{choice.kcal:,}  /  {choice.protein / 1000:.1f}  /  {choice.fiber / 1000:.1f}"
                    if choice.kcal
                    else "No meals"
                )
                t(x, top + 27, label, 9.3, BOLD, width=94)
        self.rule(34, 616, 578)
        t(34, 646, "Sunday prep", 16, TITLE)
        for y, num, body in (
            (668, "04", "Shop by aisle. Protein weights are raw. Grains and pulses are already cooked."),
            (
                689,
                "05",
                "Cut out the seven bag labels. Weigh each raw portion and keep the cooked split visible.",
            ),
            (
                710,
                "06",
                "Try the Wednesday swap on paper. Each person can mark a change for the next week.",
            ),
        ):
            t(34, y, num, 10, BOLD, GREEN)
            t(61, y, body, 10)
        t(
            34,
            735,
            "Source  USDA FoodData Central, SR Legacy. Values are estimates. Check food labels and individual restrictions.",
            8.7,
            REG,
            GRAY,
        )
        self.c.showPage()

    def portions(self, number, indices):
        t = self.text
        self.page(
            number,
            DAYS[indices[0]] + " to " + DAYS[indices[-1]],
            "Read across for each person. Meat and seafood show cooked ounces. Rice, quinoa and pulses show cooked grams.",
        )
        for row, day in enumerate(indices):
            top = 114 + 158 * row
            self.rect(34, top, 544, 20, TINT)
            t(42, top + 14, DAYS[day], 11, BOLD, GREEN)
            t(570, top + 14, "B ONLY" if day == 1 else "TWO SERVINGS", 8, BOLD, GREEN, "right")
            amounts = defaultdict(dict)
            for member, plan in self.plans.items():
                for slot, key, amount in plan["days"][day].quantities:
                    amounts[slot, key][member] = amount
            for slot, key in enumerate(self.week["menu"][day]):
                x = 35 + 183 * slot
                meal = self.meals[key]
                t(x, top + 34, SLOTS[slot].upper(), 8, BOLD, RUST)
                t(x + 125, top + 34, "A", 8, BOLD, GREEN, "right")
                t(x + 170, top + 34, "B", 8, BOLD, GREEN, "right")
                t(x, top + 47, meal["name"], 10.3, BOLD, width=173)
                for j, item in enumerate(meal["lines"]):
                    y = top + 60 + 10.9 * j
                    food = self.food[item]
                    t(x, y, name(item, food), 9.2, REG, GRAY, width=90)
                    for dx, member in ((125, "A"), (170, "B")):
                        qty = amounts[slot, item].get(member)
                        label = measure(qty, food["unit"]) if qty is not None else "–"
                        t(x + dx, y, label, 9.2, BOLD, INK, "right", 34)
        if number == 3:
            self.rule(34, 606, 578)
            t(34, 632, "What to weigh", 16, TITLE)
            for j, line in enumerate(
                (
                    "Count eggs, whole wheat pitas and medium bananas by piece. The yogurt is plain and nonfat.",
                    "Weigh oats dry and vegetables as edible raw portions. Oils are in teaspoons. Use drained pulse weights.",
                    "The totals include every listed ingredient. Record any extra toppings, sauces or leftovers on page 6.",
                    "Weights support planning only. Use a verified recipe for cooking and safe handling.",
                )
            ):
                t(34, 655 + j * 19, line, 10, REG, GRAY, width=542)
        self.c.showPage()

    def shopping(self):
        t = self.text
        self.page(
            4,
            "One shopping list",
            "For the original week. Check pantry stock first. Package sizes are examples. Buy at least the amount in the Need column.",
        )
        groups = defaultdict(list)
        for key, row in self.run["groceries"].items():
            groups[self.food[key]["aisle"]].append((key, row))
        self.rect(34, 113, 544, 21, GREEN)
        for x, label in (
            (55, "INGREDIENT"),
            (282, "NEED"),
            (406, "STORE UNIT"),
            (491, "BUY"),
            (567, "EXTRA"),
        ):
            t(x, 127, label, 8, BOLD, "#FFFFFF", "left" if x == 55 else "right")
        y = 134
        for group in ("Protein", "Dairy + eggs", "Produce", "Grains + pulses", "Pantry"):
            self.rect(34, y, 544, 17, TINT)
            t(40, y + 12, group.upper() + ("   /   RAW" if group == "Protein" else ""), 8.5, BOLD, GREEN)
            y += 17
            for key, row in sorted(groups[group], key=lambda pair: self.food[pair[0]]["name"]):
                food = self.food[key]
                unit = food["unit"]
                label = name(key, food)
                if key in ("rice", "quinoa", "chickpeas", "lentils"):
                    label += " (cooked)"
                self.c.setStrokeColor(self.color(GRAY))
                self.c.rect(40, 792 - y - 11.5, 7.5, 7.5, fill=0)
                t(55, y + 11.5, label, 9.7)
                if "pack" in food:
                    pack = food["pack"]
                    desc = f"{n(row['buy'] / pack)} x {measure(pack, unit)}"
                else:
                    desc = "As needed"
                t(406, y + 11.5, desc, 9.4, REG, GRAY, "right")
                for x, field in ((282, "required"), (491, "buy"), (567, "surplus")):
                    text = measure(row[field], unit) if row[field] else "–"
                    t(x, y + 11.5, text, 9.6, BOLD if field == "buy" else REG, INK, "right")
                y += 15.5
        self.rule(34, y + 1, 578)
        t(
            34,
            y + 18,
            "Produce quantities are edible weights. Allow for trimming. Eggs, bananas and pitas are counts.",
            9,
            REG,
            GRAY,
        )
        t(
            34,
            y + 33,
            "Rice and quinoa assume precooked packs. Use plain cooked chickpeas and lentils by drained weight.",
            9,
            REG,
            GRAY,
        )
        self.c.showPage()

    def labels(self):
        t = self.text
        self.page(
            5,
            "Dinner bag labels",
            "Cut along the dashed lines. Raw weight goes in the bag. Cooked weights are plating targets. Write the prep date on each label.",
        )
        for i, bag in enumerate(self.run["bags"]):
            x, y = 34 + 276 * (i % 2), 113 + 157 * (i // 2)
            self.c.setStrokeColor(self.color(GRAY))
            self.c.setDash(3, 3)
            self.c.rect(x, 792 - y - 148, 267, 148, fill=0)
            self.c.setDash()
            t(x + 11, y + 18, DAYS[bag.day].upper(), 9.5, BOLD, GREEN)
            t(x + 254, y + 18, f"BAG   {i + 1:02}", 8.5, BOLD, GRAY, "right")
            t(x + 11, y + 41, self.meals[bag.recipe]["name"], 16, TITLE)
            t(
                x + 11,
                y + 61,
                f"{n(bag.raw)} oz raw   /   {self.food[bag.ingredient]['name']}",
                12,
                BOLD,
                GREEN,
            )
            self.rule(x + 11, y + 70, x + 254)
            parts = list(bag.portions.values())
            quantities = "     ".join(f"{key}  {n(v)} oz" for key, v in bag.portions.items())
            t(x + 11, y + 87, "Cooked     " + quantities, 10.5, BOLD)
            if len(parts) == 2:
                factor = gcd(*(int(2 * q) for q in parts))
                split = " to ".join(str(int(2 * q) // factor) for q in parts)
                t(
                    x + 11,
                    y + 102,
                    "If yield differs, split A to B in the ratio " + split + ".",
                    9,
                    REG,
                    GRAY,
                )
            else:
                t(x + 11, y + 102, "One serving for B.", 9, REG, GRAY)
            if bag.fish_warning:
                t(x + 11, y + 116, "Frozen fish in vacuum packaging must be removed", 8.8, BOLD, RUST)
                t(x + 11, y + 127, "from the packaging before refrigerator thawing.", 8.8, BOLD, RUST)
            t(x + 11, y + 140, "Prep date   ______________________", 8.5, REG, GRAY)
        t(322, 610, "Before you prep", 16, TITLE)
        for i, line in enumerate(
            (
                "Use the original week on page 1.",
                "The alternative on page 6 changes the labels.",
                "Yields are estimates. Weigh the cooked batch",
                "before dividing it. No cooking schedules have",
                "been verified for these portions.",
            )
        ):
            t(322, 632 + i * 16, line, 9.8, REG, GRAY)
        t(322, 720, "Fish notice   /   FDA Food Code §3-501.13(E)", 8.5, BOLD, GREEN)
        self.c.showPage()

    def review(self, other):
        t = self.text
        self.page(
            6,
            "Try one change together",
            "Practice only. Pages 1–5 use the original salmon dinner. Rebuild the full week before shopping for an alternative.",
        )
        t(34, 132, "Wednesday   /   Salmon + greens to Greek chicken", 16, TITLE)
        t(
            34,
            153,
            "Both diners keep their calorie targets. Dinner changes B's snack too. The yogurt takes 5 g more walnuts.",
            9.5,
            REG,
            GRAY,
        )
        old = self.run["bags"][3]
        new = other["bags"][3]
        for x, label, bag in ((34, "ORIGINAL", old), (312, "ALTERNATIVE", new)):
            self.rect(x, 170, 266, 75, TINT)
            t(x + 12, 188, label, 8.5, BOLD, GREEN)
            t(x + 12, 209, f"{n(bag.raw)} oz raw   /   {self.food[bag.ingredient]['name']}", 14, TITLE)
            t(
                x + 12,
                229,
                "Cooked    " + "      ".join(f"{k}  {n(q)} oz" for k, q in bag.portions.items()),
                10,
                BOLD,
            )
        t(34, 275, "Purchases that change", 15, TITLE)
        t(578, 275, "Original  to  alternative", 9, BOLD, GRAY, "right")
        changes = []
        for key in sorted(self.run["groceries"].keys() | other["groceries"].keys()):
            before, after = [r["groceries"].get(key, {}).get("buy", 0) for r in (self.run, other)]
            food = self.food[key]
            if before != after:
                changes.append((name(key, food), f"{n(before)}   to   {measure(after, food['unit'])}"))
        for j, (label, change) in enumerate(changes):
            x = 34 + 278 * (j // 6)
            y = 302 + 21 * (j % 6)
            t(x, y, label)
            t(x + 257, y, change, 10, BOLD, GREEN, "right")
            self.rule(x, y + 6, x + 257)
        t(34, 461, "Questions for both adults", 17, TITLE)
        questions = [
            "Which day would you actually repeat? Is the Monday solo dinner practical for B?",
            "Would 350 g of cooked rice at dinner work? Would you use 4.1 kg of yogurt in one week?",
            "Which dinner would you swap? Note any ingredients, pack sizes or bag weights to change.",
        ]
        for j, question in enumerate(questions):
            y = 486 + j * 87
            t(34, y, question, 10.1, BOLD, width=540)
            for k, member in enumerate(("A", "B")):
                t(35, y + 23 + 22 * k, member, 9, BOLD, GREEN)
                self.rule(53, y + 25 + 22 * k, 578)
        t(
            34,
            735,
            "Review both sets of notes before adopting a household menu. Keep names and personal goals out of shared test data.",
            8.6,
            REG,
            GRAY,
        )
        self.c.showPage()

    def build(self, alternative):
        self.overview()
        self.portions(2, range(4))
        self.portions(3, range(4, 7))
        self.shopping()
        self.labels()
        self.review(alternative)
        self.c.save()


def audit_files(directory, catalog, result):
    with (directory / "days.csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream)
        out.writerow(
            [
                "day",
                "adult",
                "target_kcal",
                "actual_kcal",
                "delta_kcal",
                "protein_g",
                "protein_floor_g",
                "fiber_g",
                "fiber_floor_g",
            ]
        )
        for i, day in enumerate(DAYS):
            for member, plan in result["plans"].items():
                choice = plan["days"][i]
                target = plan["targets"][i]
                protein, fiber = plan["floors"] if target else (0, 0)
                out.writerow(
                    [
                        day,
                        member,
                        target,
                        choice.kcal,
                        choice.kcal - target,
                        choice.protein / 1000,
                        protein / 1000,
                        choice.fiber / 1000,
                        fiber / 1000,
                    ]
                )
    with (directory / "bags.csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream)
        out.writerow(
            ["day", "recipe", "ingredient", "raw_oz", "A_cooked_oz", "B_cooked_oz", "fish_warning"]
        )
        for bag in result["bags"]:
            out.writerow(
                [
                    DAYS[bag.day],
                    bag.recipe,
                    bag.ingredient,
                    n(bag.raw),
                    *(n(bag.portions.get(m, 0)) for m in ("A", "B")),
                    bag.fish_warning,
                ]
            )
    with (directory / "portions.csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream)
        out.writerow(
            ["day", "adult", "slot", "recipe", "ingredient", "amount", "unit", "food_state", "fdc_id"]
        )
        for person, plan in result["plans"].items():
            for i, choice in enumerate(plan["days"]):
                for slot, key, qty in choice.quantities:
                    food = catalog["ingredients"][key]
                    out.writerow(
                        [
                            DAYS[i],
                            person,
                            SLOTS[slot],
                            plan["menu"][i][slot],
                            key,
                            n(qty),
                            food["unit"],
                            food["state"],
                            food["fdc"],
                        ]
                    )
    with (directory / "shopping.csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream)
        out.writerow(
            [
                "aisle",
                "ingredient",
                "unit",
                "buy_state",
                "required",
                "buy",
                "surplus",
                "A_share",
                "B_share",
                "pack_size",
                "yield",
            ]
        )
        for key, row in result["groceries"].items():
            food = catalog["ingredients"][key]
            out.writerow(
                [
                    food["aisle"],
                    key,
                    food["unit"],
                    "raw" if "yield" in food else food["state"],
                    *(n(row[field]) for field in ("required", "buy", "surplus")),
                    *(round(float(row["shares"].get(m, 0)), 6) for m in ("A", "B")),
                    food.get("pack", ""),
                    food.get("yield", ""),
                ]
            )


def main():
    catalog, week = read("catalog.json"), read("example_week.json")
    result = solve(catalog, week)
    alternative = swap_week(catalog, week)
    if result["status"] != "optimal" or alternative["status"] != "optimal":
        raise ValueError("Walkthrough requires two complete, strict sample weeks")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    Packet(OUTPUT / "week-for-two.pdf", catalog, week, result).build(alternative)
    audit_files(OUTPUT, catalog, result)
    print("Wrote sample packet and reconciliation files to", OUTPUT)


if __name__ == "__main__":
    main()
