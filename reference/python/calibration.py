"""Confirmed intake and 21-day estimates for one adult on household dates (§4.7)."""

from datetime import date, timedelta
from fractions import Fraction as Q
from itertools import pairwise

from energy import number


def _day(value):
    parsed = date.fromisoformat(value) if isinstance(value, str) else None
    if parsed is None or parsed.isoformat() != value:
        raise ValueError("Use a local date in YYYY-MM-DD")
    return parsed


def _confirmed(record):
    status = record.get("status")
    kcal = record.get("kcal")
    if status == "untracked" and kcal is None:
        return None
    if status not in ("as_planned", "adjusted", "replaced"):
        raise ValueError("Invalid intake status or untracked amount")
    if status == "as_planned" and not record.get("revision"):
        raise ValueError("Planned intake requires a published revision")
    if type(kcal) is not int or kcal < 0:
        raise ValueError("Confirm a nonnegative whole kcal amount")
    return kcal


def confirm(day, status, *, published=None, kcal=None):
    """Copy one day's amount from a published member week or record an actual total."""
    _day(day)
    record = {"status": status}
    if status == "as_planned":
        if kcal is not None or not published or day not in published.get("kcal", {}):
            raise ValueError("Select the published revision for this date")
        record.update(revision=published.get("revision"), kcal=published["kcal"][day])
    elif kcal is not None:
        record["kcal"] = kcal
    _confirmed(record)
    return record


def calibrate(
    *, first_weigh_in, latest_weigh_in, weights_lb, intake, goals_lb_per_week, exclude_first_week=False
):
    """Prefer the latest complete window. Always report gaps in the latest due window.

    Each goal is the saved loss rate at the start of its seven-day interval.
    A prompt indicates how observed loss compares with that goal, never a new goal.
    """
    first, latest = _day(first_weigh_in), _day(latest_weigh_in)
    span = (latest - first).days
    if span < 0 or span % 7 or type(exclude_first_week) is not bool:
        raise ValueError("Supply weekly weigh-in dates and a boolean first-week preference")
    first_offset = 7 if exclude_first_week else 0
    # Include any still-needed future dates for a short history.
    days = [(first + timedelta(days=i)).isoformat() for i in range(max(span, first_offset + 21) + 1)]
    totals = {day: _confirmed(row) for day, row in intake.items()}
    result = {"window": None, "review": None}
    for end in range(len(days) - 1, first_offset + 20, -7):
        readings = days[end - 21 : end + 1 : 7]
        period = days[end - 21 : end]
        required = ([first_weigh_in] if exclude_first_week else []) + readings
        missing_weights = [d for d in required if d > latest_weigh_in or weights_lb.get(d) is None]
        # A short history can already include logs since the last scheduled weigh-in.
        missing_intake = [d for d in period if totals.get(d) is None]
        if end == len(days) - 1:
            result.update(missing_weights=missing_weights, missing_intake=missing_intake)
        if missing_weights or missing_intake:
            continue

        weights = [number(weights_lb, day) for day in readings]
        losses = [a - b for a, b in pairwise(weights)]
        change = weights[-1] - weights[0]
        total = sum(totals[d] for d in period)
        result["window"] = {
            "start": readings[0],
            "end": readings[-1],
            "confirmed_kcal": total,
            "change_lb": change,
            "weekly_losses_lb": losses,
            "estimated_kcal_per_day": (total - 3500 * change) / 21,
        }
        if end == span and all(goals_lb_per_week.get(d) is not None for d in readings[:-1]):
            goals = {number(goals_lb_per_week, d, zero_ok=True) for d in readings[:-1]}
            if len(goals) == 1:
                goal = goals.pop()
                if min(losses) > goal + Q(1, 2):
                    result["review"] = "faster"
                elif max(losses) < goal - Q(1, 2):
                    result["review"] = "slower"
        break
    return result
