from collections import defaultdict
import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Account
from ..services.dates import add_months, parse_month
from ..services.converter import Converter
from ..services.finance import Analyzer, balances, net_worth, net_worth_history

router = APIRouter(prefix="/analysis", tags=["analysis"])


def _analyzer(db: Session, today: dt.date | None) -> Analyzer:
    return Analyzer(db, today=today)


@router.get("/summary")
def summary(today: dt.date | None = None, db: Session = Depends(get_db)):
    """Main dashboard data: net worth, balances by currency and month totals."""
    a = _analyzer(db, today)
    bal = balances(db)
    by_currency: dict[str, dict] = defaultdict(lambda: {"total": Decimal(0), "total_base": Decimal(0)})
    for c in db.scalars(select(Account).where(Account.archived.is_(False), Account.include_in_total.is_(True))):
        s = bal.get(c.id, c.initial_balance)
        by_currency[c.currency_code]["total"] += s
        by_currency[c.currency_code]["total_base"] += a.conv.to_base(s, c.currency_code)
    first = a.today.replace(day=1)
    t, prev = a.month(first), a.month(add_months(first, -1))
    return {
        "base_currency": a.conv.base,
        "net_worth": net_worth(db, a.conv, bal),
        "by_currency": [{"currency": k, **v} for k, v in sorted(by_currency.items(), key=lambda x: -x[1]["total_base"])],
        "month": first.strftime("%Y-%m"),
        "month_income": t.income,
        "month_expenses": t.expenses,
        "month_savings": t.savings,
        "previous_month_income": prev.income,
        "previous_month_expenses": prev.expenses,
        "trend": a.trend(first, 6),
        "top_categories": a.month_categories(first)[:5],
    }


@router.get("/month")
def month(month: str | None = None, today: dt.date | None = None, db: Session = Depends(get_db)):
    """Month detail: totals, categories and cumulative daily spending."""
    a = _analyzer(db, today)
    first = parse_month(month) if month else a.today.replace(day=1)
    t = a.month(first)
    prev = a.month(add_months(first, -1))
    return {
        "month": first.strftime("%Y-%m"),
        "income": t.income,
        "expenses": t.expenses,
        "savings": t.savings,
        "savings_rate": float(t.savings / t.income * 100) if t.income else None,
        "previous_month_income": prev.income,
        "previous_month_expenses": prev.expenses,
        "categories": a.month_categories(first),
        "daily": a.daily_expenses(first),
        "previous_month_daily": a.daily_expenses(add_months(first, -1)),
    }


@router.get("/trend")
def trend(months: int = 12, until: str | None = None, today: dt.date | None = None, db: Session = Depends(get_db)):
    a = _analyzer(db, today)
    end = parse_month(until) if until else a.today.replace(day=1)
    return a.trend(end, max(1, min(months, 60)))


@router.get("/projection")
def projection(today: dt.date | None = None, db: Session = Depends(get_db)):
    return _analyzer(db, today).projection()


@router.get("/net-worth-history")
def history(months: int = 12, today: dt.date | None = None, db: Session = Depends(get_db)):
    """Month-end net worth for the last `months` months (see `net_worth_history`)."""
    conv = Converter(db)
    points = net_worth_history(db, conv, max(1, min(months, 120)), today or dt.date.today())
    return {"base_currency": conv.base, "points": points}
