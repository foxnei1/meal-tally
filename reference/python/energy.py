"""Exact, deterministic adult planning inputs and product review flags (§§2.1, 4.1)."""

from dataclasses import dataclass
from datetime import date, timedelta
from fractions import Fraction as Q

KG_PER_LB = Q("0.45359237")
CM_PER_IN = Q("2.54")
ACTIVITY = tuple(map(Q, ("1.2", "1.375", "1.55", "1.725")))
THRESHOLDS = {"female": 1200, "male": 1500}


class TargetError(ValueError):
    """A target validation failure with a stable code for the parity contract."""

    def __init__(self, code, message, member=None):
        self.code, self.member = code, member
        super().__init__(f"{member} / {message}" if member else message)


def rounded(n, d=1):
    """Nearest integer, ties up for nonnegative values."""
    return (2 * n + d) // (2 * d)


def number(record, key, *, zero_ok=False):
    value = record.get(key)
    try:
        if isinstance(value, bool):
            raise TypeError
        # JSON decimals already arrive as fractions. Interpret floats from direct callers
        # by their decimal spelling so that 1.55 is the same activity factor either way.
        result = Q(str(value)) if isinstance(value, float) else Q(value)
        if result < 0 or (not zero_ok and not result):
            raise ValueError
    except (TypeError, ValueError, ZeroDivisionError, OverflowError) as error:
        kind = "nonnegative" if zero_ok else "positive"
        raise ValueError(f"{key} must be a finite {kind} number") from error
    return result


@dataclass(frozen=True)
class Energy:
    goal_mode: str
    tdee: Q
    budget: int
    bmr: Q | None = None
    equation: str | None = None
    weight_lb: Q | None = None

    @property
    def average(self):
        return Q(self.budget, 7)

    @property
    def implied_loss(self):
        return (7 * self.tdee - self.budget) / 3500


def measurement(profile, metric, imperial, factor):
    if (metric in profile) == (imperial in profile):
        raise ValueError(f"Supply exactly one of {metric} or {imperial}")
    if metric in profile:
        return number(profile, metric)
    return number(profile, imperial) * factor


def estimate(person):
    """Preserve the original TDEE-only sample. New profiles must select a goal."""
    if "biometrics" not in person and "goal_mode" not in person:
        tdee = number(person, "tdee")
        budget = rounded(7 * number(person, "average"))
        if budget <= 0:
            raise TargetError("NONPOSITIVE_BUDGET", "Nonpositive weekly budget")
        return Energy("manual_average", tdee, budget)

    bio = person.get("biometrics")
    if not isinstance(bio, dict) or "tdee" in person:
        raise ValueError("Provide biometrics without a precomputed tdee")
    equation = bio.get("equation")
    if equation not in ("male", "female"):
        raise ValueError("Select the male or female equation")
    age = number(bio, "age")
    if age < 18:
        raise ValueError("The planning model requires age 18 or older")
    activity = number(bio, "activity")
    if activity not in ACTIVITY:
        raise ValueError("Unsupported activity factor")
    kg = measurement(bio, "weight_kg", "weight_lb", KG_PER_LB)
    cm = measurement(bio, "height_cm", "height_in", CM_PER_IN)
    bmr = 10 * kg + Q(25, 4) * cm - 5 * age + (5 if equation == "male" else -161)
    tdee = bmr * activity
    if tdee <= 0:
        raise ValueError("Nonpositive energy estimate")
    mode = person.get("goal_mode")
    if mode == "loss_rate":
        raw = 7 * tdee - 3500 * number(person, "loss_lb_per_week", zero_ok=True)
    elif mode == "manual_average":
        raw = 7 * number(person, "average")
    else:
        raise ValueError("Select goal_mode loss_rate or manual_average")
    budget = rounded(raw)
    if budget <= 0:
        raise TargetError("NONPOSITIVE_BUDGET", "Nonpositive weekly budget")
    return Energy(mode, tdee, budget, bmr, equation, kg / KG_PER_LB)


def nutrient_floors(person):
    """Return the two daily floors in integer mg, consistent with the portion solver."""
    protein = person.get("protein")
    if isinstance(protein, dict):
        grams = number(protein, "goal_weight_lb") * number(protein, "grams_per_lb")
    else:
        grams = number(person, "protein", zero_ok=True)
    fiber = number(person, "fiber", zero_ok=True) if "fiber" in person else Q(25)
    return [rounded(grams * 1000), rounded(fiber * 1000)]


def calendar(week):
    """Use explicit local dates, independent of the machine clock."""
    if "week_start" not in week:
        if any("biometrics" in p for p in week["members"].values()):
            raise ValueError("Personalized weeks require week_start, a Sunday in YYYY-MM-DD")
        return ()
    try:
        start = date.fromisoformat(week["week_start"])
        dates = tuple((start + timedelta(days=i)).isoformat() for i in range(7))
        if start.weekday() != 6 or dates[0] != week["week_start"]:
            raise ValueError
    except (ValueError, TypeError, OverflowError) as error:
        raise ValueError("week_start must be a Sunday in YYYY-MM-DD") from error
    return dates


def review(name, energy, dates, fast, values, *, stage):
    """Target and resolved flags coexist. A feasible plan may require review."""
    if energy.equation is None:
        # The legacy fixture has neither a body weight nor an equation. Never infer one.
        return []
    threshold = THRESHOLDS[energy.equation]
    warnings = []

    def flag(code, value, limit, *, day=None, unit="kcal/day"):
        warnings.append(
            {
                "member": name,
                "code": code,
                "stage": stage,
                "dates": dates if day is None else (dates[day],),
                "value": value,
                "threshold": limit,
                "unit": unit,
            }
        )

    average = Q(sum(values), 7)
    if average < threshold:
        flag("LOW_AVERAGE", average, threshold)
        if fast is not None:
            flag("FAST_WITH_LOW_AVERAGE", average, threshold, day=fast)
    for day, kcal in enumerate(values):
        if day != fast and kcal < threshold:
            flag("LOW_EATING_DAY", kcal, threshold, day=day)
    limit = energy.weight_lb / 100
    resolved = (7 * energy.tdee - sum(values)) / 3500
    if stage == "target" and energy.implied_loss > limit:
        flag("HIGH_IMPLIED_LOSS", energy.implied_loss, limit, unit="lb/week")
    elif stage == "resolved" and energy.implied_loss <= limit < resolved:
        flag("HIGH_IMPLIED_LOSS", resolved, limit, unit="lb/week")
    return warnings


def review_text(warning):
    dates = warning["dates"]
    period = dates[0] if len(dates) == 1 else f"{dates[0]} through {dates[-1]}"
    return (
        f"{warning['member']} {period}  {warning['stage']} {warning['code']}  "
        f"{float(warning['value']):.3f} {warning['unit']}  "
        f"review threshold {float(warning['threshold']):.3f} {warning['unit']}"
    )
