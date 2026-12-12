"""Local meal times and planned gaps, independent of nutrition and menu sharing."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from energy import TargetError

WINDOW_MINUTES = 6 * 60
DEFAULT_START = "12:00"


def minutes(value, field):
    if not isinstance(value, str) or len(value) != 5 or value[2] != ":":
        raise ValueError(f"{field} must use HH:MM")
    hh, mm = value[:2], value[3:]
    if not (hh + mm).isascii() or not (hh + mm).isdigit() or int(hh) >= 24 or int(mm) >= 60:
        raise ValueError(f"{field} must use HH:MM")
    return int(hh) * 60 + int(mm)


def clock(value):
    return f"{value // 60:02}:{value % 60:02}"


def local_time(day, offset, zone):
    """Reject missing or ambiguous local times instead of guessing a DST fold."""
    naive = datetime.combine(day, datetime.min.time()) + timedelta(minutes=offset)
    local = naive.replace(tzinfo=zone)
    if (
        local.astimezone(UTC).astimezone(zone) != local
        or local.utcoffset() != local.replace(fold=1).utcoffset()
    ):
        raise ValueError(f"Choose another time for {naive:%Y-%m-%d %H:%M} in {zone}")
    return local


def meal_schedule(person, dates, time_zone):
    """Resolve the recurring local schedule. A full fast has no meal slots.

    An absent flag preserves older profiles. The enabled interval is on every
    eating day, including refeed and feast. Compute gaps from the preceding
    window close, assuming the same schedule just outside this preview week.
    """
    enabled = person.get("daily_18_6", False)
    if type(enabled) is not bool:
        raise ValueError("daily_18_6 must be true or false")
    start = minutes(person.get("window_start", DEFAULT_START), "window_start") if enabled else 720
    end = start + WINDOW_MINUTES
    if end > 1440:
        raise ValueError("The six-hour window must end by midnight")
    fields = ("first_meal_time", "snack_time", "dinner_time")
    slots = tuple(
        minutes(person.get(key, clock(start + shift)), key) for key, shift in zip(fields, (0, 180, 330))
    )
    if not slots[0] < slots[1] < slots[2]:
        raise ValueError("Schedule the first meal, snack and dinner in order")
    if enabled and (slots[0] < start or slots[2] > end):
        raise TargetError(
            "OUTSIDE_WINDOW", f"All meals must fit the daily 18:6 window {clock(start)} to {clock(end)}"
        )
    fast = person.get("fast")
    times = tuple(map(clock, slots))
    result = {
        "daily_18_6": enabled,
        "window": (clock(start), clock(end)) if enabled else None,
        "meal_times": tuple(() if day == fast else times for day in range(7)),
        "fast_interval": None,
    }
    if not enabled:
        return result
    if not dates or not time_zone:
        raise ValueError("Daily 18:6 needs week_start and the household time_zone")
    try:
        zone = ZoneInfo(time_zone)
    except (TypeError, ValueError, ZoneInfoNotFoundError) as error:
        raise ValueError("Choose an IANA household time_zone") from error
    for day, iso in enumerate(dates):
        current = date.fromisoformat(iso)
        if day == fast:
            # A Saturday or Sunday fast crosses the edge of the displayed week.
            before = local_time(current - timedelta(days=1), end, zone)
            after = local_time(current + timedelta(days=1), slots[0], zone)
            gap = after.astimezone(UTC) - before.astimezone(UTC)
            result["fast_interval"] = {
                "window_close": before.isoformat(timespec="minutes"),
                "next_meal": after.isoformat(timespec="minutes"),
                "minutes": gap // timedelta(minutes=1),
            }
            continue
        for offset in {start, *slots, end}:
            local_time(current, offset, zone)
    return result
