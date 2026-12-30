"""Printable kitchen companion. Meal numbers match the menus in meal-guide.pdf."""

from guide import BOLD, INK, LINE, MUTED, PAPER, REG, SEA, SLOTS, SUN, WHITE
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

CHART = "https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures"
EGGS = "https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety"
HANDLING = "https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling"


def cookbook(data, path):
    c = Canvas(str(path), pagesize=(612, 792), invariant=1)
    c.setTitle("Meal Tally | Mediterranean kitchen")
    c.setAuthor("Meal Tally")
    foods = data["foods"]
    book = data["book"]
    prep = book["prep"]
    meals = sorted(data["meals"], key=lambda m: (m["tier"], m["name"].lower()))

    def block(x, top, width, height, color, radius=0):
        c.setFillColor(HexColor(color))
        c.roundRect(x, 792 - top - height, width, height, radius, fill=1, stroke=0)

    def line(x, y, s, size=10, font=REG, color=INK, end=None, right=False):
        if end:
            size = min(size, size * (end - x) / c.stringWidth(s, font, size))
        if size < 8:
            raise ValueError(s)
        c.setFillColor(HexColor(color))
        c.setFont(font, size)
        (c.drawRightString if right else c.drawString)(x, 792 - y, s)

    def link(x, y, title, url):
        line(x, y, title, 9.5, BOLD, SEA)
        end = x + c.stringWidth(title, BOLD, 9.5)
        block(x, y + 2, end - x, 0.5, SEA)
        c.linkURL(url, (x, 792 - y - 4, end, 792 - y + 11), relative=0, thickness=0)

    def footer():
        block(30, 735, 552, 1, LINE)
        line(
            30,
            751,
            "Recipe drafts "
            + book["version"]
            + "   /   Untested in the kitchen. No verified bag cooking schedules.",
            9,
            REG,
            MUTED,
        )
        line(
            582,
            751,
            f"{c.getPageNumber():02}   /   {2 + (len(meals) + 1) // 2}",
            9,
            BOLD,
            SEA,
            right=True,
        )
        link(30, 769, "FoodSafety.gov thermometer chart", CHART)
        link(220, 769, "FDA egg guidance", EGGS)
        link(335, 769, "FDA safe food handling", HANDLING)
        line(450, 751, "Prep guide · p. 2", 9, BOLD, SEA)
        c.linkAbsolute("", "prep", (448, 38, 533, 52), thickness=0)
        line(582, 769, "Return to index", 9.5, BOLD, SEA, right=True)
        c.linkAbsolute("", "start", (499, 19, 582, 34), thickness=0)
        c.showPage()

    c.bookmarkPage("start")
    c.addOutlineEntry("Recipe index", "start")
    block(0, 0, 612, 100, SEA)
    block(33, 23, 10, 10, SUN, 5)
    line(53, 32, "MEAL TALLY     /     RECIPES FOR TWO", 10, BOLD, WHITE)
    line(32, 62, "Mediterranean kitchen", 26, BOLD, WHITE)
    line(
        33,
        84,
        "Choose a dish to jump to its steps. The numbers match the weekly meal guide.",
        11,
        REG,
        WHITE,
    )
    for i, m in enumerate(meals):
        x = 30 + 280 * (i // 24)
        y = 116 + 21 * (i % 24)
        if i % 2 == 0:
            block(x, y, 271, 21, PAPER, 3)
        line(x + 6, y + 14, f"{i + 1:02}", 9.5, BOLD, SEA)
        line(x + 30, y + 14, m["name"], 10.5, REG, INK, x + 264)
        c.linkAbsolute("", m["key"], (x, 792 - y - 21, x + 270, 792 - y), thickness=0)
    line(32, 651, "Cooking for two", 14, BOLD)
    for j, s in enumerate(
        [
            "Cards give one base serving. In Three weeks, choose a meal and print the recipe for the actual A and B amounts.",
            "See page 2 for cooking raw ingredients, measuring spices and preparing separate portions.",
            prep["seasoning"],
            "For warm dishes, start with freshly cooked food or reheat leftovers to 165°F (74°C). Check with a food thermometer.",
            "For salmon or shrimp labeled to stay frozen until use, remove vacuum packaging before refrigerator thawing.",
        ]
    ):
        line(32, 669 + j * 14, s, 10.1, REG, MUTED, 580)
    footer()

    c.bookmarkPage("prep")
    c.addOutlineEntry("Preparation and safe temperatures", "prep")
    block(0, 0, 612, 60, SEA)
    line(30, 38, "Preparation and safe temperatures", 22, BOLD, WHITE)
    y = 82

    def note(title, body):
        nonlocal y
        lines = simpleSplit(body, REG, 10, 435)
        line(30, y, title, 10, BOLD, SEA, 136)
        for s in lines:
            line(145, y, s, 10)
            y += 12
        y += 5

    note("Equipment", prep["kit"])
    note("Separate portions", prep["shared"])
    note("Spices", prep["spices"])
    note("Serving warm", prep["cooked"])
    note("Cold food and leftovers", prep["storage"])
    note("Eggs", prep["egg"])
    note("Pita", prep["pita"])
    note("Raw purchases", prep["handling"])
    for key, text in prep["components"].items():
        note(foods[key]["name"], text)
    if y > 716:
        raise ValueError("Preparation guide overflow")
    link(30, 720, "FDA Food Code §3-501.13(E) · thawing vacuum-packed seafood", prep["fishCode"])
    footer()

    for i, m in enumerate(meals):
        key = m["key"]
        method = book["recipes"][key]
        if i % 2 == 0:
            block(0, 0, 612, 47, SEA)
            block(31, 19, 10, 10, SUN, 5)
            line(52, 28, "MEAL TALLY     /     MEDITERRANEAN KITCHEN", 11, BOLD, WHITE)
            line(581, 28, "ONE BASE SERVING PER RECIPE", 9, BOLD, WHITE, right=True)
        top = 63 + 337 * (i % 2)
        c.bookmarkPage(key, fit="FitH", top=792 - top + 5)
        c.addOutlineEntry(f"{i + 1:02}  {m['name']}", key)
        line(31, top + 13, f"{i + 1:02}   /   {SLOTS[m['slot']].upper()}", 9, BOLD, SEA)
        tool_width = 385
        tool_size = min(10, 10 * tool_width / c.stringWidth(method["tools"], BOLD, 10))
        line(580, top + 13, method["tools"], tool_size, BOLD, MUTED, right=True)
        line(30, top + 39, m["name"], 19, BOLD, INK, 580)
        block(30, top + 53, 177, 258, PAPER, 8)
        line(41, top + 74, "INGREDIENTS", 9, BOLD, SEA)
        for j, (k, q) in enumerate(m["base"].items()):
            f = foods[k]
            label = {
                "yogurt": "Nonfat Greek yogurt",
                "cottage": "2% cottage cheese",
                "tuna": "Tuna in water",
                "bread": "Wheat bread",
                "pita": "Wheat pita",
            }.get(k, f["name"])
            u = f["unit"]
            if u == "slice" and q != 1:
                u = "slices"
            amount = f"{q:g}" if u == "each" else f"{q:g} {u}"
            y = top + 94 + j * 17
            line(41, y, label, 10, REG, INK, 194 - c.stringWidth(amount, BOLD, 10) - 5)
            line(196, y, amount, 10, BOLD, SEA, right=True)
        units = []
        for state in ("cooked", "drained"):
            names = [k for k in m["base"] if foods[k]["state"] == state]
            if names:
                units.append(f"Weigh {', '.join(names)} {state}.")
        if "oats" in m["base"]:
            units.append("Weigh oats dry.")
        if "potato" in m["base"]:
            units.append("Weigh potatoes raw.")
        if "salmon" in m["base"] or "shrimp" in m["base"]:
            units.append("Remove vacuum wrap before refrigerator thawing.")
        if not units:
            units.append("Weigh edible portions only.")
        notes = simpleSplit(" ".join(units), REG, 9.1, 154)
        if len(notes) > 5 or y > top + 294 - 11 * len(notes):
            raise ValueError(f"Ingredient overflow for {key}")
        for j, s in enumerate(reversed(notes)):
            line(41, top + 296 - 11 * j, s, 9.1, REG, MUTED)
        for size in [11.5, 11, 10.5, 10]:
            parts = [simpleSplit(step["text"], REG, size, 331) for step in method["steps"]]
            gap = size * 1.27
            if sum(len(p) * gap + 9 for p in parts) <= 262:
                break
        else:
            raise ValueError(f"Directions overflow for {key}")
        y = top + 67
        for j, part in enumerate(parts):
            block(220, y - 12, 18, 18, SUN, 9)
            line(226, y + 1, str(j + 1), 10, BOLD)
            for s in part:
                line(246, y, s, size)
                y += gap
            y += 9
        if i % 2:
            footer()
        else:
            block(30, top + 326, 552, 0.7, LINE)
    c.save()
