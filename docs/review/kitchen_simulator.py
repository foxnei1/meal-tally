#!/usr/bin/env python3
"""Step-by-step Kitchen Simulator and Mediterranean Cuisine Auditor for Meal Tally.

Reads reference/python/catalog.json and reference/python/recipes.json (read-only),
simulates pantry/fridge inventory, appliances (oven, stovetop burners, toaster,
refrigerator, blender, sink), cooking temperatures, durations, doneness cues,
multi-diner unequal portioning, and evaluates Mediterranean cuisine alignment for
every built-in recipe.

Usage:
    python docs/review/kitchen_simulator.py
    python docs/review/kitchen_simulator.py --json docs/review/simulation_results.json
"""

from __future__ import annotations

import argparse
import json
import re
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = ROOT / "reference" / "python" / "catalog.json"
RECIPES_PATH = ROOT / "reference" / "python" / "recipes.json"


# ---------------------------------------------------------------------------
# Data models for the simulated kitchen
# ---------------------------------------------------------------------------

@dataclass
class Issue:
    severity: str          # "blocker" | "high" | "medium" | "low" | "info"
    code: str
    step: int | None       # 1-indexed step number, or None for recipe-level
    category: str          # "inventory" | "appliance" | "temperature" | "timing" | "tools" | "safety" | "scaling" | "seasoning" | "prerequisite"
    message: str


@dataclass
class InventoryItem:
    key: str
    name: str
    aisle: str
    catalog_state: str     # "raw" | "cooked" | "drained" | "as sold"
    unit: str
    base_qty: float
    min_qty: float
    max_qty: float
    g_per_unit: float
    storage: str           # "fridge" | "pantry" | "fridge_prep"
    temp_f: float          # 40.0 fridge, 68.0 pantry
    remaining_fraction: float = 1.0
    prep_states: list[str] = field(default_factory=list)
    used_in_steps: list[int] = field(default_factory=list)
    is_lever: bool = False
    lever_role: str | None = None


@dataclass
class OvenState:
    used: bool = False
    mode: str | None = None        # "roast" | "bake" | "broil"
    temps_f: list[int] = field(default_factory=list)
    rack_specified: bool = False
    time_specified: bool = False
    doneness_specified: bool = False
    parchment_rated: bool = False
    vessel_specified: bool = False


@dataclass
class BurnerEvent:
    step: int
    action: str                    # "boil" | "simmer" | "steam" | "saute" | "dry_toast" | "cook_eggs" | "cook_oats"
    vessel: str
    heat_level: str | None
    time_specified: bool
    doneness_specified: bool
    water_mentioned: bool


@dataclass
class ApplianceLog:
    oven: OvenState = field(default_factory=OvenState)
    burners: list[BurnerEvent] = field(default_factory=list)
    toaster_used: bool = False
    toaster_needed_but_skipped: bool = False
    fridge_chill_used: bool = False
    fridge_chill_time_specified: bool = False
    blender_used: bool = False
    warm_pita_requested: bool = False
    warm_pita_has_tool: bool = True
    warm_pita_method_specified: bool = True
    thermometer_used: bool = False
    thermometer_temps_f: list[int] = field(default_factory=list)


@dataclass
class StepTrace:
    step_num: int
    declared_uses: list[str]
    matched_in_text: list[str]
    missing_from_text: list[str]
    unlisted_in_uses: list[str]
    actions: list[str]
    appliances_touched: list[str]
    est_minutes_1_diner: int
    est_minutes_2_diners: int


@dataclass
class MedScore:
    recipe_id: str
    name: str
    tier: str
    rating: int            # 1..5
    score: int             # 0..100
    label: str
    heritage: str
    breakdown: dict[str, int]
    strengths: list[str]
    deductions: list[str]


@dataclass
class RecipeSimResult:
    recipe_id: str
    name: str
    tier: str
    slot: int
    tools_listed: str
    base_kcal: float
    min_kcal: float
    max_kcal: float
    smaller_portion_kcal: float | None
    cook_mode_2_diners: str   # "parallel_assembly" | "shared_batch" | "sequential_per_diner" | "separate_pots_or_turns"
    est_minutes_1_diner: int
    est_minutes_2_diners: int
    plate_a_wait_minutes_2_diners: int
    prereq_cooked_items: list[str]
    prereq_raw_proteins: list[str]
    appliances: ApplianceLog
    step_traces: list[StepTrace]
    issues: list[Issue]
    med_score: MedScore


# ---------------------------------------------------------------------------
# Ingredient aliases for reliable text matching in cooking steps
# ---------------------------------------------------------------------------

INGREDIENT_SYNONYMS: dict[str, list[str]] = {
    "chicken": ["chicken"],
    "salmon": ["salmon", "fish"],
    "steak": ["sirloin", "steak", "meat"],
    "shrimp": ["shrimp"],
    "rice": ["rice"],
    "quinoa": ["quinoa"],
    "oats": ["oats", "oat"],
    "lentils": ["lentils", "lentil"],
    "chickpeas": ["chickpeas", "chickpea", "hummus"],
    "tomato": ["tomatoes", "tomato"],
    "cucumber": ["cucumber"],
    "spinach": ["spinach", "leaves", "greens"],
    "pepper": ["peppers", "pepper"],
    "broccoli": ["broccoli"],
    "garlic": ["garlic"],
    "lemon": ["lemon"],
    "banana": ["banana"],
    "blueberries": ["blueberries", "berries"],
    "raspberries": ["raspberries", "berries"],
    "walnuts": ["walnuts", "walnut"],
    "almonds": ["almonds", "almond"],
    "chia": ["chia"],
    "oil": ["oil"],
    "egg": ["eggs", "egg"],
    "pita": ["pita", "pitas"],
    "feta": ["feta"],
    "yogurt": ["yogurt"],
    "cottage": ["cottage cheese", "cottage"],
    "avocado": ["avocado"],
    "oregano": ["oregano"],
    "beans": ["beans", "bean"],
    "bulgur": ["bulgur", "tabbouleh"],
    "pasta": ["pasta"],
    "bread": ["bread", "toast"],
    "tuna": ["tuna"],
    "ricotta": ["ricotta"],
    "parmesan": ["parmesan"],
    "tahini": ["tahini"],
    "pistachios": ["pistachios", "pistachio"],
    "cinnamon": ["cinnamon"],
    "paprika": ["paprika"],
    "cumin": ["cumin"],
    "parsley": ["parsley"],
    "basil": ["basil"],
    "onion": ["onion", "onions"],
    "eggplant": ["eggplant"],
    "zucchini": ["zucchini"],
    "mushroom": ["mushrooms", "mushroom"],
    "olives": ["olives", "olive"],
    "potato": ["potatoes", "potato", "wedges"],
    "pear": ["pear"],
    "orange": ["orange"],
    "strawberries": ["strawberries", "strawberry", "berries"],
    "date": ["dates", "date"],
}

PANTRY_PRODUCE = {"onion", "garlic", "potato"}
RAW_PROTEIN_PREP = {"chicken", "salmon", "steak", "shrimp"}
PRECOOKED_GRAINS_LEGUMES = {"rice", "quinoa", "bulgur", "pasta", "lentils", "chickpeas", "beans"}
SMALL_GRAM_SPICES = {"oregano", "cinnamon", "paprika", "cumin"}

# Explicit culinary heritage & Mediterranean alignment metadata for all 48 built-in dishes.
# Evaluated on a 5-dimension 100-point rubric:
#   fat_seasoning (0-25), heritage_identity (0-30), starch_legume (0-20),
#   protein_dairy (0-15), produce_pattern (0-10)
MED_HERITAGE: dict[str, dict[str, Any]] = {
    # Tier A - Everyday first meals
    "berry": {
        "heritage": "North American / Nordic wellness oatmeal bowl",
        "identity": 10,
        "notes_pos": ["Plain Greek yogurt, walnuts, and berries fit Mediterranean dietary nutrition"],
        "notes_neg": ["Rolled oats + chia seeds + blueberry porridge is Northern European/American wellness food, not Mediterranean cuisine", "No olive oil, Mediterranean herbs, or regional flavor profile"],
    },
    "pita": {
        "heritage": "Eastern Mediterranean / Levantine-Greek stuffed pita",
        "identity": 26,
        "notes_pos": ["Whole-wheat pita, mashed chickpeas, olive oil, feta, spinach, tomato, and eggs form a classic Eastern Mediterranean breakfast"],
        "notes_neg": ["Lacks salt, pepper, or herbs (za'atar/oregano/parsley) to season the chickpea mash and eggs"],
    },
    "lentil": {
        "heritage": "Greek / Eastern Mediterranean lentil salad",
        "identity": 29,
        "notes_pos": ["Iconic Mediterranean lentil, tomato, cucumber, feta, lemon, and olive oil salad with whole-wheat pita"],
        "notes_neg": ["Would benefit from fresh herbs (parsley/mint/oregano) and seasoning"],
    },
    "tuna_toast": {
        "heritage": "Italian / Tuscan (tonno e fagioli crostini)",
        "identity": 30,
        "notes_pos": ["Classic Tuscan white bean and tuna pairing with lemon, olive oil, parsley, and tomato on crisp toast"],
        "notes_neg": ["Uses canned unsalted tuna in water rather than olive-oil packed tuna (mitigated by 2 tsp olive oil)"],
    },
    "shakshuka": {
        "heritage": "North African / Levantine classic (Maghrebi shakshuka)",
        "identity": 30,
        "notes_pos": ["Hallmark North African/Levantine dish with tomato, sweet pepper, onion, cumin, paprika, olive oil, chickpeas, eggs, and pita"],
        "notes_neg": ["Traditional shakshuka also uses garlic and salt/pepper, and a higher tomato ratio for poaching"],
    },
    "pear_oats": {
        "heritage": "Italian-accented oatmeal (fusion)",
        "identity": 14,
        "notes_pos": ["Ricotta, pear, cinnamon, and walnuts echo Italian autumn flavors"],
        "notes_neg": ["Hot boiled oatmeal porridge is not a traditional Mediterranean breakfast"],
    },
    "mushroom_oats": {
        "heritage": "Modern American savory oatmeal with Italian accents",
        "identity": 11,
        "notes_pos": ["Uses olive oil, garlic, spinach, Parmesan, and an orange side"],
        "notes_neg": ["Savory mushroom oatmeal is a modern American wellness dish, not Mediterranean cuisine"],
    },
    "frittata": {
        "heritage": "Italian classic (frittata di zucchine) + Mediterranean lentil salad",
        "identity": 29,
        "notes_pos": ["Traditional Italian zucchini-onion frittata with feta, olive oil, pita, and tomato-lentil salad"],
        "notes_neg": ["No herbs (basil/parsley/oregano) or salt/pepper in the frittata"],
    },
    "mezze": {
        "heritage": "Levantine mezze plate (with American cottage cheese side)",
        "identity": 22,
        "notes_pos": ["Authentic hummus (chickpeas, tahini, lemon) with pita, cucumber, and sweet pepper"],
        "notes_neg": ["Serving 180 g American 2% cottage cheese alongside hummus is non-Mediterranean (labneh or Greek yogurt would be authentic)"],
    },
    "basil_toast": {
        "heritage": "Italian crostini with garlic lentils & spinach",
        "identity": 28,
        "notes_pos": ["Classic Italian ricotta-tomato-basil crostini paired with olive oil, garlic, spinach, and lentils"],
        "notes_neg": ["No salt or black pepper on raw tomatoes or lentils"],
    },
    "orange_chia": {
        "heritage": "Mediterranean-accented muesli (Swiss/American base, Maghrebi fruit/nuts)",
        "identity": 17,
        "notes_pos": ["Greek yogurt, orange, Medjool dates, and pistachios evoke North African/Sicilian flavors"],
        "notes_neg": ["Cold soaked rolled oats + chia seeds is Swiss/American overnight-oats style rather than traditional Mediterranean"],
    },
    # Tier B - Hearty first meals
    "brunch": {
        "heritage": "Western / California brunch plate with pita & yogurt",
        "identity": 14,
        "notes_pos": ["Includes whole-wheat pita, olive oil, spinach, tomato, eggs, and Greek yogurt"],
        "notes_neg": ["Avocado + blueberry yogurt + scrambled egg brunch plate reads as California/American cafe food rather than regional Mediterranean"],
    },
    "tortilla": {
        "heritage": "Spanish classic (tortilla de patatas) + Spanish-style paprika white beans",
        "identity": 28,
        "notes_pos": ["Recognizable Spanish potato-and-onion tortilla paired with garlic-paprika white beans, spinach, olive oil, and toast"],
        "notes_neg": ["Boiling potatoes in water instead of gently poaching them in olive oil alters the classic Spanish tortilla technique"],
    },
    "strawberry_toast": {
        "heritage": "Franco-American brunch (ricotta French toast)",
        "identity": 12,
        "notes_pos": ["Part-skim ricotta, cinnamon, pistachios, and olive oil pan-brush nod toward Italian flavors"],
        "notes_neg": ["French toast topped with banana and strawberries is an American brunch dish, not traditional Mediterranean cuisine"],
    },
    "tuna_pita": {
        "heritage": "Mediterranean-California fusion pita platter",
        "identity": 18,
        "notes_pos": ["Chickpea, parsley, tomato, lemon, and tahini salad with whole-wheat pita is strongly Levantine"],
        "notes_neg": ["Avocado-mashed tuna filling is California/American fusion rather than traditional Mediterranean (which uses olive oil/lemon)"],
    },
    # Tier C - Snacks
    "banana": {
        "heritage": "American fitness / diet snack",
        "identity": 6,
        "notes_pos": ["Almonds and whole fruit fit general whole-food nutrition"],
        "notes_neg": ["2% cottage cheese + banana + almonds has virtually no Mediterranean culinary identity"],
    },
    "raspberry": {
        "heritage": "Generic healthy snack (Greek yogurt + berries + walnuts)",
        "identity": 18,
        "notes_pos": ["Greek yogurt with walnuts and fruit echoes Mediterranean yogurt bowls"],
        "notes_neg": ["Very generic; raspberries are less hallmark Mediterranean than figs, citrus, pomegranate, or honeyed yogurt"],
    },
    "oat_snack": {
        "heritage": "American fitness parfait",
        "identity": 10,
        "notes_pos": ["Greek yogurt and almonds align with Mediterranean dietary patterns"],
        "notes_neg": ["Cooked oatmeal + banana + chia seed parfait is North American gym/wellness food, not Mediterranean cuisine"],
    },
    "ricotta_berries": {
        "heritage": "Italian / Sicilian-style ricotta dessert cup",
        "identity": 24,
        "notes_pos": ["Whipped ricotta with cinnamon, strawberries, and Sicilian-style pistachios feels genuinely Italian"],
        "notes_neg": ["Part-skim ricotta thinned with water is a diet adaptation of traditional whole-milk ricotta"],
    },
    "pea_dip": {
        "heritage": "Levantine classic (hummus bi tahini)",
        "identity": 30,
        "notes_pos": ["Textbook Levantine hummus with chickpeas, tahini, lemon, cumin, cucumber, and warm pita"],
        "notes_neg": ["No olive oil drizzle or garlic (still authentically recognizable)"],
    },
    "olive_cottage": {
        "heritage": "Mediterranean-flavored American cottage cheese bowl",
        "identity": 13,
        "notes_pos": ["Olives, cucumber, tomato, and oregano bring Greek salad aromatics"],
        "notes_neg": ["2% cottage cheese base is American diet food rather than Mediterranean labneh, Greek yogurt, or feta; no olive oil"],
    },
    "date_boats": {
        "heritage": "North African / Sicilian-inspired stuffed dates",
        "identity": 27,
        "notes_pos": ["Medjool dates, ricotta, walnuts, and orange slices are classic Maghrebi/Sicilian flavor combinations"],
        "notes_neg": ["Ratio is mostly a plate of plain ricotta with ~2 dates on top"],
    },
    "egg_toast": {
        "heritage": "Modern American/Australian cafe avocado toast",
        "identity": 10,
        "notes_pos": ["Whole-wheat toast, lemon, parsley, paprika, and egg fit healthy dietary guidelines"],
        "notes_neg": ["Avocado toast with hard-boiled eggs is modern Western cafe fare, not Mediterranean cuisine; no olive oil"],
    },
    "pear_cottage": {
        "heritage": "American diet snack",
        "identity": 7,
        "notes_pos": ["Pear, cinnamon, and walnuts are wholesome ingredients"],
        "notes_neg": ["2% cottage cheese + sliced pear is a classic American diet plate, not Mediterranean cuisine"],
    },
    "bean_dip": {
        "heritage": "Italian / Provençal white bean dip",
        "identity": 29,
        "notes_pos": ["White beans, garlic, lemon, olive oil, fresh basil, and Parmesan with sweet pepper strips is strongly Italian/Mediterranean"],
        "notes_neg": ["Lacks salt/pepper; raw grated garlic can be pungent"],
    },
    "tahini_oats": {
        "heritage": "Modern wellness energy bites with Levantine tahini accent",
        "identity": 14,
        "notes_pos": ["Tahini and cinnamon lend a Middle Eastern note"],
        "notes_neg": ["Raw oat + mashed banana + chia energy bites are modern American fitness snacks, not traditional Mediterranean"],
    },
    "orange_crunch": {
        "heritage": "Mediterranean-accented yogurt & oat bowl",
        "identity": 17,
        "notes_pos": ["Greek yogurt, orange, Medjool dates, and almonds reflect Mediterranean/Maghrebi pairings"],
        "notes_neg": ["Warm boiled oatmeal layered into yogurt is a hybrid fitness parfait rather than a regional Mediterranean snack"],
    },
    # Tier D - Dinners
    "lemon": {
        "heritage": "American fitness macro bowl with Greek lemon-garlic dressing",
        "identity": 16,
        "notes_pos": ["Olive oil, lemon juice, and garlic dressing is Mediterranean"],
        "notes_neg": ["Plain chicken breast + brown rice + steamed broccoli is the archetypal American bodybuilder macro bowl rather than a Mediterranean dish"],
    },
    "pepper": {
        "heritage": "Mediterranean-adjacent macro bowl (sirloin, quinoa, peppers)",
        "identity": 15,
        "notes_pos": ["Olive oil, garlic, red peppers, and spinach fit Mediterranean cooking"],
        "notes_neg": ["Lean sirloin (red meat) + Andean quinoa lacks clear regional Mediterranean culinary identity; no Mediterranean herbs or acid"],
    },
    "greek": {
        "heritage": "Greek chicken bowl (with non-traditional quinoa base)",
        "identity": 25,
        "notes_pos": ["Oregano, lemon, olive oil, feta, tomato, cucumber, and chicken are unmistakable Greek flavors"],
        "notes_neg": ["Uses South American quinoa instead of traditional Greek rice pilaf, bulgur, orzo, or potatoes"],
    },
    "shrimp": {
        "heritage": "Mediterranean-style garlic-lemon shrimp bowl (with brown rice)",
        "identity": 22,
        "notes_pos": ["Seafood (shrimp) with garlic, olive oil, lemon, sweet peppers, and spinach is strongly Mediterranean"],
        "notes_neg": ["Brown rice is a generic diet starch rather than Mediterranean orzo, crusty bread, bulgur, or arborio/pilaf rice"],
    },
    "salmon": {
        "heritage": "American fitness macro bowl with lemon-olive oil",
        "identity": 16,
        "notes_pos": ["Fatty fish (salmon) + olive oil + lemon align well with Mediterranean diet nutrition"],
        "notes_neg": ["Salmon + brown rice + steamed broccoli/spinach is a generic Western health bowl rather than a regional Mediterranean preparation"],
    },
    "steak": {
        "heritage": "Mediterranean-style sirloin & oregano chickpea bowl (with brown rice)",
        "identity": 21,
        "notes_pos": ["Chickpeas, sweet peppers, oregano, feta, and olive oil deliver strong Greek/Mediterranean notes"],
        "notes_neg": ["Combines red meat (sirloin) with brown rice; no acid (lemon/vinegar)"],
    },
    "herb": {
        "heritage": "Greek-inspired oregano chicken bowl (with brown rice)",
        "identity": 23,
        "notes_pos": ["Tomato, dried oregano, olive oil, feta, spinach, and chicken are classic Greek staples"],
        "notes_neg": ["Uses brown rice instead of Mediterranean grain/potato, and omits lemon juice"],
    },
    "shawarma": {
        "heritage": "Levantine classic (spiced chicken over bulgur tabbouleh with tahini)",
        "identity": 30,
        "notes_pos": ["Bulgur, abundant parsley, tomato, cucumber, lemon, tahini, cumin, paprika, olive oil, and chicken are deeply Levantine"],
        "notes_neg": ["Traditional tabbouleh also uses mint and finer parsley-to-bulgur ratio; still an authentic standout"],
    },
    "chicken_pasta": {
        "heritage": "Italian-style tomato, zucchini & basil whole-wheat pasta",
        "identity": 27,
        "notes_pos": ["Whole-wheat pasta, olive oil, garlic, tomato, fresh basil, zucchini, and Parmesan are quintessential Italian"],
        "notes_neg": ["Adding sliced chicken breast directly to pasta is more Italian-American than traditional Italian (though common in Mediterranean diet plans)"],
    },
    "chicken_tray": {
        "heritage": "Spanish / Mediterranean sheet-pan paprika potatoes & chicken",
        "identity": 27,
        "notes_pos": ["Roasted potatoes, red pepper, onion, garlic, paprika, olive oil, lemon, and parsley are strongly Spanish/Mediterranean"],
        "notes_neg": ["Chicken is pre-cooked separately rather than roasted with the vegetables"],
    },
    "chicken_caponata": {
        "heritage": "Sicilian-inspired eggplant caponata (adapted, with quinoa)",
        "identity": 23,
        "notes_pos": ["Eggplant, tomato, olives, onion, olive oil, basil, and lemon evoke Sicilian caponata"],
        "notes_neg": ["Missing caponata's defining sweet-sour agrodolce (vinegar/capers/celery); uses Andean quinoa instead of bread/bulgur/pasta"],
    },
    "salmon_citrus": {
        "heritage": "Sicilian / Eastern Mediterranean citrus-pistachio salmon over bulgur",
        "identity": 29,
        "notes_pos": ["Fatty fish, orange, pistachios, lemon, olive oil, spinach, and bulgur are quintessential Sicilian/Levantine Mediterranean"],
        "notes_neg": ["No fresh herbs (mint/parsley/dill)"],
    },
    "salmon_potato": {
        "heritage": "Mediterranean / Greek-Italian warm lemon-olive-bean potato salad with salmon",
        "identity": 29,
        "notes_pos": ["Potatoes, white beans, olives, cucumber, parsley, lemon, olive oil, and salmon hit every Mediterranean hallmark"],
        "notes_neg": ["No red onion/garlic or capers, though still deeply authentic"],
    },
    "shrimp_saganaki": {
        "heritage": "Greek classic (garides saganaki) over bulgur",
        "identity": 30,
        "notes_pos": ["Classic Greek shrimp in spiced tomato-onion-garlic-oregano-olive oil sauce topped with feta, served over bulgur"],
        "notes_neg": ["Traditional saganaki uses a splash of ouzo/white wine; water/tomato base is a solid alcohol-free adaptation"],
    },
    "shrimp_pasta": {
        "heritage": "Italian coastal classic (lemon garlic shrimp & zucchini pasta)",
        "identity": 29,
        "notes_pos": ["Coastal Italian pasta with shrimp, zucchini, garlic, olive oil, lemon, parsley, and Sicilian-style toasted almonds"],
        "notes_neg": ["None significant (could use lemon zest/black pepper)"],
    },
    "steak_tagliata": {
        "heritage": "Tuscan classic (tagliata di manzo) with oregano roasted potatoes",
        "identity": 27,
        "notes_pos": ["Classic Tuscan sliced steak over greens & tomatoes with shaved Parmesan, lemon, olive oil, and oregano potatoes"],
        "notes_neg": ["Uses spinach instead of traditional peppery arugula (rucola); red meat should stay occasional in Mediterranean diet"],
    },
    "steak_tahini": {
        "heritage": "Levantine-inspired sirloin, mushrooms & tahini over bulgur",
        "identity": 26,
        "notes_pos": ["Bulgur, tahini-lemon sauce, parsley, olive oil, onion, and mushrooms give clear Levantine character"],
        "notes_neg": ["Red meat (sirloin) with mushrooms is a slight modern fusion; lacks warm Levantine spices (cumin/sumac)"],
    },
    "tuna_pasta": {
        "heritage": "Sicilian classic (pasta col tonno e olive)",
        "identity": 30,
        "notes_pos": ["Authentic Southern Italian/Sicilian pantry pasta with tuna, tomatoes, olives, garlic, olive oil, parsley, and lemon"],
        "notes_neg": ["Uses canned tuna in water rather than olive-oil packed tuna (mitigated by measured olive oil)"],
    },
    "stuffed_pepper": {
        "heritage": "Greek / Mediterranean stuffed peppers (gemista-style, with quinoa)",
        "identity": 24,
        "notes_pos": ["Red peppers stuffed with lentils, tomato, garlic, oregano, olive oil, and broiled feta strongly echo Greek gemista"],
        "notes_neg": ["Uses South American quinoa alongside lentils instead of traditional rice or bulgur"],
    },
    "eggplant_pasta": {
        "heritage": "Sicilian classic (pasta alla Norma-style baked pasta)",
        "identity": 30,
        "notes_pos": ["Roasted eggplant, tomato, fresh basil, whole-wheat pasta, ricotta, Parmesan, spinach, and olive oil are textbook Sicilian/Italian"],
        "notes_neg": ["Missing garlic in the tomato sauce"],
    },
    "bean_skillet": {
        "heritage": "Mediterranean / Spanish-North African braised white beans & eggs",
        "identity": 28,
        "notes_pos": ["White beans simmered in olive oil, garlic, cumin, tomato, and spinach with poached eggs and whole-wheat toast"],
        "notes_neg": ["No herbs (parsley/oregano) or salt/pepper"],
    },
}


# ---------------------------------------------------------------------------
# Mediterranean cuisine scoring engine
# ---------------------------------------------------------------------------

MED_HERBS_SPICES = {"oregano", "basil", "parsley", "cumin", "paprika", "garlic", "lemon", "olives", "tahini"}
MED_STARCHES_LEGUMES = {"chickpeas", "lentils", "beans", "bulgur", "pasta", "pita", "bread", "potato"}
NON_MED_STARCHES = {"quinoa", "rice", "oats"}
MED_PRODUCE = {"tomato", "cucumber", "pepper", "eggplant", "zucchini", "spinach", "onion", "orange", "date", "pear"}
NON_MED_PRODUCE = {"avocado", "banana", "chia", "broccoli"}


def evaluate_mediterranean(meal_id: str, meal: dict[str, Any], foods: dict[str, Any]) -> MedScore:
    lines = set(meal["lines"].keys())
    meta = MED_HERITAGE[meal_id]
    strengths = list(meta["notes_pos"])
    deductions = list(meta["notes_neg"])

    # 1. Core fat & seasoning profile (0-25)
    fat_pts = 0
    if "oil" in lines:
        fat_pts += 12
    elif "tahini" in lines or "olives" in lines:
        fat_pts += 9
    elif lines & {"walnuts", "almonds", "pistachios"}:
        fat_pts += 7
    elif "avocado" in lines:
        fat_pts += 4
    aromatics = len(lines & MED_HERBS_SPICES)
    if "cinnamon" in lines:
        aromatics += 0.5
    fat_pts += min(13, int(round(aromatics * 4.5)))
    fat_pts = min(25, fat_pts)

    # 2. Culinary heritage & dish identity (0-30)
    identity_pts = int(meta["identity"])

    # 3. Starch / grain / legume alignment (0-20)
    has_med_starch = bool(lines & MED_STARCHES_LEGUMES)
    has_non_med = bool(lines & NON_MED_STARCHES)
    if has_med_starch and not has_non_med:
        starch_pts = 20
    elif has_med_starch and has_non_med:
        starch_pts = 13
    elif not has_med_starch and not has_non_med:
        # Pure fruit/dairy/nut snack
        starch_pts = 14
    else:
        # Only oats, quinoa, or brown rice
        starch_pts = 7

    # 4. Protein & dairy alignment (0-15)
    protein_pts = 13
    if lines & {"salmon", "shrimp", "tuna", "chickpeas", "lentils", "beans"}:
        protein_pts = 15
    elif lines & {"chicken", "egg", "yogurt", "feta", "ricotta", "parmesan"}:
        protein_pts = 13
    if "cottage" in lines:
        protein_pts -= 6
    if "steak" in lines:
        protein_pts -= 3
    protein_pts = max(3, min(15, protein_pts))

    # 5. Produce & dietary pattern fit (0-10)
    med_prod = len(lines & MED_PRODUCE)
    non_med_prod = len(lines & NON_MED_PRODUCE)
    produce_pts = min(10, max(3, 6 + med_prod * 2 - non_med_prod * 2))

    total = fat_pts + identity_pts + starch_pts + protein_pts + produce_pts

    if total >= 85:
        rating, label = 5, "Authentic Mediterranean"
    elif total >= 70:
        rating, label = 4, "Strong Mediterranean"
    elif total >= 55:
        rating, label = 3, "Mediterranean-Adjacent"
    elif total >= 40:
        rating, label = 2, "Weak / Generic Fitness"
    else:
        rating, label = 1, "Off-Cuisine"

    return MedScore(
        recipe_id=meal_id,
        name=meal["name"],
        tier=meal["tier"],
        rating=rating,
        score=total,
        label=label,
        heritage=meta["heritage"],
        breakdown={
            "fat_seasoning_25": fat_pts,
            "heritage_identity_30": identity_pts,
            "starch_legume_20": starch_pts,
            "protein_dairy_15": protein_pts,
            "produce_pattern_10": produce_pts,
        },
        strengths=strengths,
        deductions=deductions,
    )


# ---------------------------------------------------------------------------
# Kitchen simulator helpers
# ---------------------------------------------------------------------------

def line_bounds(spec: Any) -> tuple[float, float, float, bool, str | None]:
    if isinstance(spec, dict):
        return float(spec["min"]), float(spec["base"]), float(spec["max"]), True, spec.get("role")
    v = float(spec)
    return v, v, v, False, None


def compute_kcal(meal: dict[str, Any], foods: dict[str, Any], mode: str = "base") -> float:
    total = 0.0
    smaller = meal.get("smallerPortion")
    for k, spec in meal["lines"].items():
        mn, bs, mx, _, _ = line_bounds(spec)
        if mode == "min":
            q = mn
        elif mode == "max":
            q = mx
        elif mode == "smaller":
            q = float(smaller["amount"]) if (smaller and smaller["food"] == k) else mn
        else:
            q = bs
        f = foods[k]
        grams = q * float(f["gPerUnit"])
        total += grams * float(f["kcal"]) / 100.0
    return round(total, 2)


def mentioned_ingredients(text: str, candidate_keys: list[str]) -> list[str]:
    low = text.lower()
    found = []
    for k in candidate_keys:
        for alias in INGREDIENT_SYNONYMS.get(k, [k]):
            if re.search(rf"\b{re.escape(alias)}\b", low):
                found.append(k)
                break
    return found


def has_duration(text: str) -> bool:
    return bool(re.search(r"\b(\d+\s*(?:to|-|–)\s*\d+|\d+|few|several)\s*(min|minute|minutes|hour|hours|hr|hrs|second|seconds|overnight)\b", text.lower()))


def extract_heat_level(text: str) -> str | None:
    low = text.lower()
    for pat, label in [
        (r"\bmedium[- ]low\b", "medium-low"),
        (r"\bmedium[- ]high\b", "medium-high"),
        (r"\bmedium heat\b|\bover medium\b", "medium"),
        (r"\blow heat\b|\bon low\b|\bgentle heat\b|\bcook gently\b|\bgently warm\b|\bgently soften\b", "low / gentle"),
        (r"\bhigh heat\b|\bbring to a boil\b", "high / boil"),
        (r"\bsimmer\b", "simmer (low-medium)"),
    ]:
        if re.search(pat, low):
            return label
    return None


def extract_temps_f(text: str) -> list[int]:
    return [int(m) for m in re.findall(r"(\d{3})\s*°\s*F", text)]


def has_doneness_cue(text: str) -> bool:
    low = text.lower()
    cues = [
        "until", "firm", "tender", "fragrant", "translucent", "golden", "brown",
        "browned", "wilt", "wilted", "collapse", "soften", "softened", "thick",
        "thickened", "glossy", "pulpy", "crisp", "cloudy", "spreadable",
        "pourable", "ribbons", "ribbon", "smooth", "creamy", "no puddles",
        "no liquid", "trail should close", "fork slips", "fork-tender", "bend",
        "bends", "160°f", "165°f", "as directed on the package", "following the package",
    ]
    return any(c in low for c in cues)


# ---------------------------------------------------------------------------
# Main step-by-step recipe simulator
# ---------------------------------------------------------------------------

def simulate_recipe(meal_id: str, meal: dict[str, Any], method: dict[str, Any], foods: dict[str, Any]) -> RecipeSimResult:
    issues: list[Issue] = []
    tools_str = method["tools"]
    tools_low = tools_str.lower()
    steps = method["steps"]
    all_lines = list(meal["lines"].keys())

    # 1. Stock fridge & pantry inventory
    inventory: dict[str, InventoryItem] = {}
    prereq_cooked: list[str] = []
    prereq_raw_proteins: list[str] = []

    for k, spec in meal["lines"].items():
        f = foods[k]
        mn, bs, mx, is_lev, role = line_bounds(spec)
        if f["state"] == "cooked":
            storage = "fridge_prep"
            temp_f = 40.0
            prereq_cooked.append(k)
            if k in RAW_PROTEIN_PREP:
                prereq_raw_proteins.append(k)
        elif f["aisle"] in ("Dairy + eggs", "Protein") and k != "tuna":
            storage = "fridge"
            temp_f = 40.0
        elif f["aisle"] == "Produce" and k not in PANTRY_PRODUCE:
            storage = "fridge"
            temp_f = 40.0
        else:
            storage = "pantry"
            temp_f = 68.0

        inventory[k] = InventoryItem(
            key=k,
            name=f["name"],
            aisle=f["aisle"],
            catalog_state=f["state"],
            unit=f["unit"],
            base_qty=bs,
            min_qty=mn,
            max_qty=mx,
            g_per_unit=float(f["gPerUnit"]),
            storage=storage,
            temp_f=temp_f,
            is_lever=is_lev,
            lever_role=role,
        )

    appliances = ApplianceLog()
    step_traces: list[StepTrace] = []
    full_text_low = " ".join(s["text"].lower() for s in steps)

    # Track dressing/oil reserve states for depletion checks
    dressing_made = False
    dressing_reserved = False
    dressing_fully_used = False
    oil_reserved = False
    bread_toasted = False

    # Determine two-diner cooking concurrency mode
    sequential_phrases = [
        "cook one serving at a time",
        "cook one portion at a time",
        "one tortilla at a time",
        "cook each sauce separately",
        "make each serving separately",
        "work one plate at a time",
        "separate small skillet for each diner or cook in turns",
    ]
    if any(p in full_text_low for p in sequential_phrases):
        cook_mode_2 = "sequential_per_diner"
    elif "cook each portion separately" in full_text_low or "in its own saucepan or in turns" in full_text_low:
        cook_mode_2 = "separate_pots_or_turns"
    elif any(w in full_text_low for w in ["roast", "bake", "broil", "simmer", "wilt", "soften", "steam"]):
        cook_mode_2 = "shared_batch"
    else:
        cook_mode_2 = "parallel_assembly"

    total_min_1 = 0
    total_min_2 = 0
    plate_a_wait = 0

    # Tool presence helpers
    has_skillet = bool(re.search(r"\bskillet\b|\bsheet pan\b|\bfrying pan\b", tools_low))
    has_dry_skillet = "skillet" in tools_low
    has_saucepan = "saucepan" in tools_low
    has_lid = "lid" in tools_low or "lidded" in tools_low
    has_toaster = "toaster" in tools_low
    has_oven_ware = any(w in tools_low for w in ["sheet pan", "baking", "broiler", "dishes"])
    has_thermometer = "thermometer" in tools_low
    has_knife = "knife" in tools_low
    has_grater = "grater" in tools_low
    has_peeler = "peeler" in tools_low
    has_colander = "colander" in tools_low or "strainer" in tools_low
    has_whisk = "whisk" in tools_low
    has_bowls = "bowl" in tools_low
    recipe_has_160_therm = ("160°f" in full_text_low and "thermometer" in full_text_low)
    warm_pita_tool_ok = has_dry_skillet or has_toaster or has_oven_ware

    # 2. Walk through every step in order
    for idx, step in enumerate(steps, start=1):
        text = step["text"]
        low = text.lower()
        uses = list(step.get("uses", []))
        matched = mentioned_ingredients(text, all_lines)
        # Allow collective noun "the fruit" when those exact fruit keys are explicitly named in a later plating step
        later_text_low = " ".join(s["text"].lower() for s in steps[idx:])
        missing_from_text = [
            k for k in uses
            if k not in matched
            and not (k in ("strawberries", "banana", "pear", "orange", "blueberries", "raspberries")
                     and "fruit" in low and k in mentioned_ingredients(later_text_low, [k]))
        ]
        # Ingredients mentioned in text that were not declared in `uses` (ignoring benign forward notes like "for the eggs")
        already_used = {k for k, item in inventory.items() if item.used_in_steps}
        unlisted_in_uses = [
            k for k in matched
            if k not in uses and k not in already_used
            and not re.search(rf"(for|from|nestle)\s+(the\s+)?{k}", low)
        ]

        for k in uses:
            if k in inventory:
                inventory[k].used_in_steps.append(idx)

        if missing_from_text:
            issues.append(Issue(
                severity="high",
                code="DECLARED_INGREDIENT_NOT_IN_STEP_TEXT",
                step=idx,
                category="inventory",
                message=f"Step {idx} declares uses={missing_from_text} but the step text never mentions them.",
            ))
        if unlisted_in_uses:
            issues.append(Issue(
                severity="medium",
                code="INGREDIENT_USED_BEFORE_DECLARATION",
                step=idx,
                category="inventory",
                message=f"Step {idx} references {unlisted_in_uses} before they are introduced in `uses`.",
            ))

        actions: list[str] = []
        touched: list[str] = []
        step_min_1 = 2
        step_min_2 = 3

        # --- Check bread toasting ---
        if "bread" in inventory:
            if re.search(r"\btoast(?:ed|ing)?\s+(?:the\s+)?bread\b|\btoasted bread\b|\bsoak both sides of each slice of bread\b", low):
                bread_toasted = True
                if "toast" in low:
                    appliances.toaster_used = True
                    touched.append("toaster")
                    actions.append("toast_bread")
            elif re.search(r"\btoast\b", low) and not bread_toasted:
                appliances.toaster_needed_but_skipped = True
                issues.append(Issue(
                    severity="high",
                    code="UNTOASTED_BREAD_CALLED_TOAST",
                    step=idx,
                    category="appliance",
                    message="Step refers to 'toast' (and tools lists Toaster), but no step ever instructs the cook to toast the bread.",
                ))

        # --- Check pita warming ---
        if "pita" in inventory and re.search(r"\bwarm(?:ing)?\b.*\bpita|\bpita\b.*\bwarm", low):
            appliances.warm_pita_requested = True
            actions.append("warm_pita")
            if not warm_pita_tool_ok:
                appliances.warm_pita_has_tool = False
                issues.append(Issue(
                    severity="high",
                    code="NO_APPLIANCE_TO_WARM_PITA",
                    step=idx,
                    category="tools",
                    message=f"Step calls for warm pita, but listed tools ({tools_str}) include no skillet, toaster, oven, or microwave.",
                ))
            if not re.search(r"\b(skillet|toaster|oven|microwave)\b", low):
                appliances.warm_pita_method_specified = False
                issues.append(Issue(
                    severity="low",
                    code="PITA_WARMING_METHOD_UNSPECIFIED",
                    step=idx,
                    category="appliance",
                    message="Step instructs to serve or warm pita without stating how (dry skillet, toaster, oven, or microwave) or for how long.",
                ))

        # --- Check oven operations ---
        temps_in_step = extract_temps_f(text)
        if re.search(r"\bheat oven\b|\breduce oven\b|\broast\b|\bbake\b|\bbroil\b", low):
            appliances.oven.used = True
            touched.append("oven")
            if "broil" in low:
                appliances.oven.mode = "broil"
                actions.append("broil")
                step_min_1, step_min_2 = 5, 5
                if re.search(r"\brack\b|\binches\b", low):
                    appliances.oven.rack_specified = True
                else:
                    issues.append(Issue(
                        severity="medium",
                        code="MISSING_BROIL_RACK_GUIDANCE",
                        step=idx,
                        category="appliance",
                        message="Broiling step lacks rack-position distance guidance.",
                    ))
            else:
                if "roast" in low:
                    appliances.oven.mode = "roast"
                    actions.append("roast")
                    step_min_1, step_min_2 = 22, 24
                if "bake" in low:
                    appliances.oven.mode = "bake"
                    actions.append("bake")
                    step_min_1, step_min_2 = 20, 22
                for t in temps_in_step:
                    appliances.oven.temps_f.append(t)
                if not appliances.oven.temps_f:
                    issues.append(Issue(
                        severity="blocker",
                        code="MISSING_OVEN_TEMPERATURE",
                        step=idx,
                        category="temperature",
                        message="Oven roasting/baking step has no oven temperature (°F/°C).",
                    ))
                if "parchment" in low and "rated" in low:
                    appliances.oven.parchment_rated = True
                if any(w in low for w in ["sheet pan", "parchment", "ovenproof dish", "broiler-safe"]):
                    appliances.oven.vessel_specified = True
            if has_duration(text):
                appliances.oven.time_specified = True
            if has_doneness_cue(text):
                appliances.oven.doneness_specified = True

        # --- Check thermometer temperatures ---
        if "thermometer" in low:
            appliances.thermometer_used = True
            touched.append("thermometer")
            for t in temps_in_step:
                if t in (145, 160, 165):
                    appliances.thermometer_temps_f.append(t)
            if not has_thermometer:
                issues.append(Issue(
                    severity="medium",
                    code="MISSING_THERMOMETER_IN_TOOLS",
                    step=idx,
                    category="tools",
                    message="Step requires a food thermometer, which is missing from `tools`.",
                ))

        # --- Check stovetop operations ---
        # 1) Oats cooking
        if "oats" in uses and re.search(r"\bcook each portion separately in water\b", low):
            touched.append("stovetop")
            actions.append("cook_oats")
            step_min_1, step_min_2 = 6, 10
            appliances.burners.append(BurnerEvent(
                step=idx, action="cook_oats", vessel="saucepan",
                heat_level="package-directed", time_specified=True,
                doneness_specified=True, water_mentioned="water" in low,
            ))
            if not has_saucepan:
                issues.append(Issue(
                    severity="medium",
                    code="MISSING_SAUCEPAN_FOR_OATS",
                    step=idx,
                    category="tools",
                    message="Step boils oats in water, but `tools` does not list a saucepan.",
                ))

        # 2) Hard-boiled eggs
        if "egg" in uses and re.search(r"\bbring to a boil\b.*\bsimmer\b", low):
            touched.append("stovetop")
            actions.append("boil_eggs")
            step_min_1, step_min_2 = 14, 14
            t_spec = has_duration(text)
            appliances.burners.append(BurnerEvent(
                step=idx, action="boil_eggs", vessel="saucepan",
                heat_level="boil -> simmer", time_specified=t_spec,
                doneness_specified=has_doneness_cue(text), water_mentioned="water" in low,
            ))
            if not t_spec:
                issues.append(Issue(
                    severity="high",
                    code="BLIND_HARD_BOIL_NO_TIME",
                    step=idx,
                    category="timing",
                    message="Hard-boiling eggs in the shell instructs 'simmer until both whites and yolks are firm' with no simmer duration (e.g., 9–12 min); a cook cannot see yolk firmness through the shell.",
                ))

        # 3) Steaming
        if re.search(r"\bsteam\b", low) and "let the steam subside" not in low:
            touched.append("stovetop")
            actions.append("steam")
            step_min_1, step_min_2 = 7, 8
            water_ok = "water" in low
            heat = extract_heat_level(text)
            appliances.burners.append(BurnerEvent(
                step=idx, action="steam", vessel="lidded skillet",
                heat_level=heat, time_specified=has_duration(text),
                doneness_specified=has_doneness_cue(text), water_mentioned=water_ok,
            ))
            if not water_ok:
                issues.append(Issue(
                    severity="high",
                    code="MISSING_STEAM_WATER",
                    step=idx,
                    category="inventory",
                    message="Step instructs to steam vegetables in a lidded skillet without ever telling the cook to add water (and without specifying how much).",
                ))
            if not has_lid:
                issues.append(Issue(
                    severity="medium",
                    code="MISSING_LID_FOR_STEAM",
                    step=idx,
                    category="tools",
                    message="Step steams food but `tools` does not mention a lid.",
                ))

        # 4) Potato simmering
        if "potato" in uses and "simmer" in low:
            touched.append("stovetop")
            actions.append("boil_potatoes")
            step_min_1 = 15
            step_min_2 = 24 if ("separately" in low or "in turns" in low) else 16
            appliances.burners.append(BurnerEvent(
                step=idx, action="simmer_potatoes", vessel="saucepan",
                heat_level="simmer", time_specified=has_duration(text),
                doneness_specified=has_doneness_cue(text), water_mentioned="water" in low,
            ))
            if not has_duration(text):
                issues.append(Issue(
                    severity="low",
                    code="MISSING_COOK_TIME",
                    step=idx,
                    category="timing",
                    message="Simmering potatoes specifies no approximate duration (e.g., 10–15 min).",
                ))

        # 5) Dry skillet toasting (spices/nuts/pita)
        if re.search(r"\btoast\b.*\bdry skillet\b", low):
            touched.append("stovetop")
            actions.append("dry_toast")
            step_min_1, step_min_2 = 3, 3
            heat = extract_heat_level(text)
            appliances.burners.append(BurnerEvent(
                step=idx, action="dry_toast", vessel="skillet",
                heat_level=heat, time_specified=has_duration(text),
                doneness_specified=has_doneness_cue(text), water_mentioned=False,
            ))
            if not heat:
                issues.append(Issue(
                    severity="medium",
                    code="MISSING_HEAT_LEVEL_DRY_TOAST",
                    step=idx,
                    category="temperature",
                    message="Dry-toasting in a skillet specifies no heat level (low/medium) or time; nuts and spices scorch rapidly.",
                ))
            if "crush cumin" in low and "toast" in low:
                issues.append(Issue(
                    severity="medium",
                    code="CRUSHED_SPICE_DRY_TOAST",
                    step=idx,
                    category="temperature",
                    message="Crushing cumin seeds *before* dry-toasting risks instant scorching; whole cumin seeds should be toasted first, then crushed.",
                ))

        # 6) General stovetop sauté / wilt / soften / brown / simmer sauce / cook eggs
        is_fridge_chill_step = bool(re.search(r"\brefrigerate\b|\bchill\b", low))
        stovetop_saute = re.search(
            r"\b(wilt|soften|brown|simmer|cook the eggs|cook on low|cook gently|warm minced garlic|cook in a single layer|cook until)\b",
            low,
        )
        if stovetop_saute and not is_fridge_chill_step and "boil_eggs" not in actions and "boil_potatoes" not in actions and "roast" not in actions and "bake" not in actions:
            touched.append("stovetop")
            actions.append("stovetop_cook")
            heat = extract_heat_level(text)
            t_spec = has_duration(text)
            done_ok = has_doneness_cue(text)
            appliances.burners.append(BurnerEvent(
                step=idx, action="stovetop_cook", vessel="skillet",
                heat_level=heat, time_specified=t_spec,
                doneness_specified=done_ok, water_mentioned="water" in low,
            ))
            dur = 7 if ("simmer" in low or "brown" in low or "eggplant" in uses or "egg" in uses) else 5
            step_min_1 = dur
            step_min_2 = dur * 2 if cook_mode_2 == "sequential_per_diner" else dur + 1
            if cook_mode_2 == "sequential_per_diner":
                plate_a_wait += dur
            if not heat:
                issues.append(Issue(
                    severity="medium",
                    code="MISSING_STOVETOP_HEAT_LEVEL",
                    step=idx,
                    category="temperature",
                    message=f"Stovetop step ('{stovetop_saute.group(1)}') specifies no burner heat level (e.g., low, medium-low, medium).",
                ))
            if not t_spec:
                issues.append(Issue(
                    severity="low",
                    code="MISSING_COOK_TIME",
                    step=idx,
                    category="timing",
                    message="Stovetop cooking step specifies no approximate time range to help the cook plan or avoid scorching.",
                ))

        # --- Check mixed egg dishes vs food thermometer safety ---
        if "egg" in uses and re.search(r"\bbeat(?:en)?\b.*\begg|\begg.*\bbeat", low):
            if not recipe_has_160_therm:
                issues.append(Issue(
                    severity="medium",
                    code="MIXED_EGG_NO_THERMOMETER_IN_STEP",
                    step=idx,
                    category="safety",
                    message="Mixed/beaten egg dish omits 160°F (71°C) thermometer check from step text and `tools` (Web/Android RecipeMethod banner asks for a food thermometer on mixed egg dishes).",
                ))

        # --- Check refrigerator chilling ---
        if re.search(r"\brefrigerate\b|\bchill\b", low):
            appliances.fridge_chill_used = True
            touched.append("refrigerator")
            actions.append("chill")
            if has_duration(text):
                appliances.fridge_chill_time_specified = True
            else:
                issues.append(Issue(
                    severity="high",
                    code="MISSING_CHILL_DURATION",
                    step=idx,
                    category="timing",
                    message="Step instructs to refrigerate/chill until set/softened with no minimum time (e.g., 30 min vs overnight); a cook starting breakfast cannot tell this needs advance prep.",
                ))

        # --- Check blender ---
        if "blend" in low:
            appliances.blender_used = True
            touched.append("blender")
            actions.append("blend")

        # --- Check dressing reserve / depletion state machine ---
        if re.search(r"\bwhisk\b.*\boil|\bdressing\b", low) and not dressing_made:
            dressing_made = True
            if re.search(r"\bhalf\b.*dressing|\bhalf\b.*\blemon|\breserve\b", low):
                dressing_reserved = True
            elif re.search(r"\bfold into\b|\btoss\b", low) and "half" not in low and "remaining" not in low:
                dressing_fully_used = True
                dressing_reserved = False
        elif dressing_made:
            if re.search(r"\bhalf\b.*dressing", low):
                dressing_reserved = True
                dressing_fully_used = False
            elif re.search(r"\b(remaining|rest of)\b.*dressing|\bspoon its dressing\b", low):
                if dressing_fully_used and not dressing_reserved:
                    issues.append(Issue(
                        severity="high",
                        code="DEPLETED_DRESSING_REFERENCED",
                        step=idx,
                        category="inventory",
                        message="Step tells the cook to spoon dressing over the dish, but an earlier step folded 100% of the dressing into the salad without reserving any.",
                    ))

        # --- Check oil reserve / scorching risk ---
        if "reserve half the oil" in low or "half that diner’s oil" in low or "half its oil" in low or "most of its oil" in low:
            oil_reserved = True

        # --- Check specific hard tool omissions per step ---
        if re.search(r"\b(dice|slice|chop|mince|quarter|halve|core|slit|cut)\b", low) and not has_knife:
            issues.append(Issue(
                severity="low",
                code="MISSING_KNIFE_IN_TOOLS",
                step=idx,
                category="tools",
                message="Step requires cutting/dicing/chopping/slicing, but `tools` does not list a knife (or cutting board).",
            ))
        if re.search(r"\bgrate\b|\bshaved\b", low) and not (has_grater or has_peeler):
            issues.append(Issue(
                severity="medium",
                code="MISSING_GRATER_OR_PEELER",
                step=idx,
                category="tools",
                message="Step grates or shaves an ingredient, but `tools` omits a grater/peeler.",
            ))
        if re.search(r"\bpeel(?:ed)?\b.*(stem|stalk)", low) and not has_peeler:
            issues.append(Issue(
                severity="low",
                code="MISSING_PEELER_FOR_BROCCOLI_STEM",
                step=idx,
                category="tools",
                message="Step instructs to peel broccoli stems/stalks, but `tools` does not list a vegetable peeler or knife.",
            ))
        if re.search(r"\bdrain\b", low) and any(k in uses for k in ("broccoli", "potato", "beans", "lentils", "chickpeas", "tuna", "olives")) and not has_colander:
            issues.append(Issue(
                severity="low",
                code="MISSING_COLANDER_OR_STRAINER",
                step=idx,
                category="tools",
                message="Step drains cooked vegetables, legumes, olives, or tuna, but `tools` omits a colander or strainer.",
            ))
        if "whisk" in low and not has_whisk and "fork" not in tools_low:
            issues.append(Issue(
                severity="low",
                code="MISSING_WHISK_IN_TOOLS",
                step=idx,
                category="tools",
                message="Step instructs to whisk, but `tools` omits a whisk.",
            ))

        # --- Check reheating warm cooked items when no reheating tool/step exists ---
        warm_cooked_in_step = [
            k for k in uses
            if k in inventory and inventory[k].catalog_state == "cooked"
            and re.search(rf"\bwarm\b.*\b{k}\b|\bwarm cooked\b", low)
        ]
        if warm_cooked_in_step:
            actions.append("plate_warm_precooked")

        # --- Check garlic grating hazard ---
        if "grate the garlic" in low:
            issues.append(Issue(
                severity="low",
                code="RAW_GARLIC_BOX_GRATER_HAZARD",
                step=idx,
                category="tools",
                message="Grating 3 g (1 small clove) of raw garlic with a generic 'grater' (rather than a fine microplane or mincing) wastes garlic and risks scraped knuckles.",
            ))

        total_min_1 += step_min_1
        total_min_2 += step_min_2
        step_traces.append(StepTrace(
            step_num=idx,
            declared_uses=uses,
            matched_in_text=matched,
            missing_from_text=missing_from_text,
            unlisted_in_uses=unlisted_in_uses,
            actions=actions or ["prep_or_assemble"],
            appliances_touched=touched,
            est_minutes_1_diner=step_min_1,
            est_minutes_2_diners=step_min_2,
        ))

    # -----------------------------------------------------------------------
    # Post-execution recipe-level invariant checks
    # -----------------------------------------------------------------------

    # 1. Verify every catalog ingredient was used
    unused = [k for k, item in inventory.items() if not item.used_in_steps]
    if unused:
        issues.append(Issue(
            severity="blocker",
            code="UNUSED_CATALOG_INGREDIENT",
            step=None,
            category="inventory",
            message=f"Catalog ingredients never used in any step: {unused}.",
        ))

    # 2. Oven duration check
    if appliances.oven.used and not appliances.oven.time_specified:
        issues.append(Issue(
            severity="medium",
            code="MISSING_OVEN_TIME_ESTIMATE",
            step=None,
            category="timing",
            message=f"Oven ({appliances.oven.mode} at {appliances.oven.temps_f or ['broil']}) gives no approximate bake/roast/broil duration for meal timing.",
        ))

    # 3. Pre-cooked raw-protein & grain prerequisite gap
    if prereq_raw_proteins:
        issues.append(Issue(
            severity="high",
            code="MISSING_RAW_PROTEIN_COOK_METHOD",
            step=None,
            category="prerequisite",
            message=(
                f"Requires already-cooked {', '.join(prereq_raw_proteins)} (grocery list buys raw meat/fish via yield factor), "
                "but provides no cooking method, temperature, or safe internal temp (165°F poultry / 145°F fish, shrimp, beef) to prepare them from raw."
            ),
        ))
    precooked_grains = [k for k in prereq_cooked if k in PRECOOKED_GRAINS_LEGUMES]
    if precooked_grains:
        issues.append(Issue(
            severity="medium",
            code="MISSING_GRAIN_LEGUME_PREP_METHOD",
            step=None,
            category="prerequisite",
            message=f"Assumes pre-cooked {', '.join(precooked_grains)} without water ratios, boiling/soaking instructions, or canned-vs-dry guidance.",
        ))

    # 4. Warm dish reheating tool & instruction gap (chilled fridge meal-prep -> warm plate)
    # Only flag Tier D dinners (or recipes explicitly demanding "warm cooked <protein/grain>")
    asks_warm_precooked = bool(re.search(r"\bwarm cooked\b|\bwarm\b.*\b(shrimp|chicken|sirloin|salmon|rice|quinoa|bulgur|pasta)\b", full_text_low))
    if prereq_cooked and (meal["tier"] == "D" or asks_warm_precooked):
        if not (has_dry_skillet or has_saucepan or has_oven_ware):
            issues.append(Issue(
                severity="medium",
                code="NO_REHEAT_TOOL_FOR_PRECOOKED",
                step=None,
                category="tools",
                message=(
                    f"Tier {meal['tier']} dinner uses pre-cooked {', '.join(prereq_cooked)} "
                    f"but `tools` ({tools_str}) includes no skillet, saucepan, oven, or microwave to reheat chilled meal-prep items (and steps do not state whether to serve chilled or reheated)."
                ),
            ))
        elif asks_warm_precooked and "reheat" not in full_text_low:
            issues.append(Issue(
                severity="low",
                code="WARM_PRECOOKED_REHEAT_STEP_IMPLICIT",
                step=None,
                category="prerequisite",
                message=(
                    f"Step text asks for warm pre-cooked {', '.join(prereq_cooked)} without an explicit step to reheat refrigerated leftovers to 165°F (74°C) (reheating is mentioned only in the top banner)."
                ),
            ))

    # 5. Salmon vacuum-pack thawing mismatch between PDF and Web UI
    if "salmon" in inventory:
        issues.append(Issue(
            severity="low",
            code="SALMON_THAW_NOTE_OMITTED_IN_WEB",
            step=None,
            category="safety",
            message="PDF booklet (recipes.py) prints the FDA §3-501.13 E vacuum-pack thawing warning for salmon, but Web/Android RecipeMethod.tsx omits it.",
        ))

    # 6. Zero salt / black pepper policy check for savory dishes
    savory = meal["tier"] == "D" or any(k in inventory for k in ("egg", "tomato", "chicken", "salmon", "steak", "shrimp", "tuna", "potato", "beans", "lentils", "chickpeas", "mushroom", "eggplant", "zucchini"))
    if savory and "salt" not in full_text_low and "black pepper" not in full_text_low:
        issues.append(Issue(
            severity="low",
            code="NO_SALT_OR_PEPPER_GUIDANCE",
            step=None,
            category="seasoning",
            message="Savory dish includes no salt or black pepper (and cookbook states 'Water is the only extra ingredient'); clarify whether salt/pepper are allowed to taste or intentionally omitted.",
        ))

    # 7. Minimum oil scorching ratio check on roasted/sautéed dishes
    if "oil" in inventory and (appliances.oven.mode == "roast" or any(b.action == "stovetop_cook" for b in appliances.burners)):
        min_oil_tsp = inventory["oil"].min_qty
        # Sum max raw veg grams cooked in that oil
        cooked_veg_g = sum(
            inventory[k].max_qty * inventory[k].g_per_unit
            for k in ("potato", "pepper", "onion", "eggplant", "zucchini", "mushroom")
            if k in inventory
        )
        if cooked_veg_g >= 250 and min_oil_tsp <= 1.0:
            note = " (and oil is split across two steps!)" if oil_reserved else ""
            issues.append(Issue(
                severity="medium",
                code="LOW_OIL_SCORCHING_RISK",
                step=None,
                category="scaling",
                message=f"At min oil ({min_oil_tsp:g} tsp) and max vegetables ({cooked_veg_g:.0f} g raw){note}, oil coverage is very sparse (~{min_oil_tsp / (cooked_veg_g / 100):.2f} tsp per 100 g), risking sticking or scorching.",
            ))

    # 8. Multi-diner sequential cooking / thermal decay check
    if cook_mode_2 == "sequential_per_diner":
        issues.append(Issue(
            severity="medium",
            code="SEQUENTIAL_COOKING_COOLING_DELAY",
            step=None,
            category="scaling",
            message=(
                f"Instructs cooking one diner's portion at a time; for 2 diners Plate A waits ~{plate_a_wait} min while Plate B cooks "
                f"(and ~{plate_a_wait * 3} min for a 4-person household) unless the cook runs multiple skillets simultaneously."
            ),
        ))

    # 9. Shared tomato base in stuffed_pepper not divided before per-diner fold
    if meal_id == "stuffed_pepper" and not has_bowls:
        issues.append(Issue(
            severity="medium",
            code="SHARED_SAUCE_SPLIT_UNSPECIFIED",
            step=3,
            category="scaling",
            message="Step 2 cooks a shared tomato-garlic-oil mixture in one skillet, then Step 3 folds each diner's unequal lentils and quinoa into 'their tomato mixture' without instructing to divide the base equally or listing mixing bowls in `tools`.",
        ))

    # 10. Small-portion 20 g oats boil-dry check
    if meal.get("smallerPortion", {}).get("food") == "oats" and float(meal["smallerPortion"]["amount"]) <= 25:
        issues.append(Issue(
            severity="low",
            code="TINY_OAT_PORTION_BOIL_RISK",
            step=1,
            category="scaling",
            message="Under a 500 kcal snack limit, `smallerPortion` drops dry oats to 20 g (~2.5 tbsp); boiling 20 g in a stovetop saucepan evaporates rapidly and scorches unless microwaved or closely watched.",
        ))

    # 11. 0.5 g family-serving spice scale resolution check
    small_spices = [k for k in SMALL_GRAM_SPICES if k in inventory and inventory[k].base_qty <= 1.0]
    if small_spices:
        issues.append(Issue(
            severity="low",
            code="SUBGRAM_SPICE_MEASURABILITY",
            step=None,
            category="scaling",
            message=f"Uses 1 g {', '.join(small_spices)} per adult (0.5 g on a half-size family serving); standard 1 g digital kitchen scales cannot resolve 0.5 g without teaspoon equivalents.",
        ))

    # 12. Edible-weight peeling note check for oranges (USDA FDC 169097 is peeled edible weight)
    if "orange" in inventory and not re.search(r"peel[^.]*orange[^.]*weigh|weigh[^.]*peeled[^.]*orange|weigh[^.]*orange[^.]*peel", full_text_low):
        issues.append(Issue(
            severity="low",
            code="ORANGE_PEEL_WEIGHING_AMBIGUITY",
            step=None,
            category="inventory",
            message="Uses raw orange by gram weight (USDA edible flesh) without explicitly instructing to weigh after peeling (unlike dates/olives).",
        ))

    # Deduplicate low-severity repeated tool warnings across steps of the same recipe
    seen_recipe_codes: set[tuple[str, str]] = set()
    deduped: list[Issue] = []
    for iss in issues:
        if iss.code in ("MISSING_KNIFE_IN_TOOLS", "MISSING_COLANDER_OR_STRAINER", "MISSING_COOK_TIME", "MISSING_STOVETOP_HEAT_LEVEL"):
            key = (iss.code, str(iss.step) if iss.severity != "low" else "recipe")
            if key in seen_recipe_codes:
                continue
            seen_recipe_codes.add(key)
        deduped.append(iss)

    med_score = evaluate_mediterranean(meal_id, meal, foods)

    return RecipeSimResult(
        recipe_id=meal_id,
        name=meal["name"],
        tier=meal["tier"],
        slot=meal["slot"],
        tools_listed=tools_str,
        base_kcal=compute_kcal(meal, foods, "base"),
        min_kcal=compute_kcal(meal, foods, "min"),
        max_kcal=compute_kcal(meal, foods, "max"),
        smaller_portion_kcal=compute_kcal(meal, foods, "smaller") if meal.get("smallerPortion") else None,
        cook_mode_2_diners=cook_mode_2,
        est_minutes_1_diner=total_min_1,
        est_minutes_2_diners=total_min_2,
        plate_a_wait_minutes_2_diners=plate_a_wait,
        prereq_cooked_items=prereq_cooked,
        prereq_raw_proteins=prereq_raw_proteins,
        appliances=appliances,
        step_traces=step_traces,
        issues=deduped,
        med_score=med_score,
    )


def run_simulation() -> dict[str, Any]:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    recipes_doc = json.loads(RECIPES_PATH.read_text(encoding="utf-8"))
    foods = catalog["ingredients"]
    meals = catalog["meals"]
    recipes = recipes_doc["recipes"]

    # Check 1-to-1 coverage between catalog meals and recipes.json
    missing_methods = sorted(set(meals) - set(recipes))
    orphan_methods = sorted(set(recipes) - set(meals))

    results: list[RecipeSimResult] = []
    for meal_id in sorted(meals, key=lambda k: (meals[k]["tier"], meals[k]["name"].lower())):
        results.append(simulate_recipe(meal_id, meals[meal_id], recipes[meal_id], foods))

    # Aggregate statistics
    sev_counts: dict[str, int] = {"blocker": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    code_counts: dict[str, list[str]] = {}
    rating_dist: dict[int, int] = {5: 0, 4: 0, 3: 0, 2: 0, 1: 0}

    for r in results:
        rating_dist[r.med_score.rating] += 1
        for iss in r.issues:
            sev_counts[iss.severity] = sev_counts.get(iss.severity, 0) + 1
            code_counts.setdefault(iss.code, [])
            if r.recipe_id not in code_counts[iss.code]:
                code_counts[iss.code].append(r.recipe_id)

    avg_med = round(sum(r.med_score.score for r in results) / len(results), 1)
    avg_rating = round(sum(r.med_score.rating for r in results) / len(results), 2)

    return {
        "catalog_version": catalog["version"],
        "recipes_version": recipes_doc["version"],
        "total_recipes": len(results),
        "total_ingredients": len(foods),
        "missing_methods": missing_methods,
        "orphan_methods": orphan_methods,
        "mediterranean_summary": {
            "average_score_100": avg_med,
            "average_rating_5": avg_rating,
            "rating_distribution": rating_dist,
        },
        "issue_severity_counts": sev_counts,
        "issues_by_code": {
            k: {"count": len(v), "recipes": v}
            for k, v in sorted(code_counts.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        },
        "recipes": [asdict(r) for r in results],
    }


def print_summary(report: dict[str, Any]) -> None:
    print(f"Meal Tally Kitchen Simulator — catalog {report['catalog_version']} / recipes {report['recipes_version']}")
    print(f"Simulated {report['total_recipes']} built-in recipes across {report['total_ingredients']} catalog ingredients.")
    ms = report["mediterranean_summary"]
    print(f"Mediterranean alignment: avg {ms['average_score_100']}/100 ({ms['average_rating_5']}/5.0) | dist={ms['rating_distribution']}")
    print(f"Issue counts by severity: {report['issue_severity_counts']}")
    print("\nTop findings by code:")
    for code, info in report["issues_by_code"].items():
        print(f"  {info['count']:2d}x  {code:38s} -> {', '.join(info['recipes'][:8])}{'...' if len(info['recipes']) > 8 else ''}")
    print("\nHigh/Blocker issues:")
    for rec in report["recipes"]:
        for iss in rec["issues"]:
            if iss["severity"] in ("blocker", "high"):
                step = f"Step {iss['step']}" if iss["step"] else "Recipe"
                print(f"  [{iss['severity'].upper()}] {rec['recipe_id']:17s} ({step:6s}) {iss['code']}: {iss['message']}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Meal Tally Kitchen Simulator & Mediterranean Cuisine Audit")
    parser.add_argument("--json", type=Path, help="Optional path to write detailed JSON simulation output")
    args = parser.parse_args()

    report = run_simulation()
    print_summary(report)
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nWrote JSON report to {args.json}")


if __name__ == "__main__":
    main()
