import calendar
import datetime as dt


def month_key(d: dt.date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def parse_month(key: str) -> dt.date:
    y, m = key.split("-")
    return dt.date(int(y), int(m), 1)


def add_months(d: dt.date, n: int) -> dt.date:
    """Add n months keeping the day when possible (Jan 31 + 1 = Feb 28/29)."""
    total = d.month - 1 + n
    y, m = d.year + total // 12, total % 12 + 1
    return dt.date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def month_range(first: dt.date) -> tuple[dt.date, dt.date]:
    last = calendar.monthrange(first.year, first.month)[1]
    return first.replace(day=1), first.replace(day=last)


def days_in_month(d: dt.date) -> int:
    return calendar.monthrange(d.year, d.month)[1]


def advance_date(d: dt.date, frequency: str) -> dt.date:
    if frequency == "weekly":
        return d + dt.timedelta(days=7)
    if frequency == "biweekly":
        return d + dt.timedelta(days=14)
    if frequency == "yearly":
        return add_months(d, 12)
    return add_months(d, 1)


# How many times per month, on average, each frequency occurs.
TIMES_PER_MONTH = {"weekly": 52 / 12, "biweekly": 26 / 12, "monthly": 1, "yearly": 1 / 12}
