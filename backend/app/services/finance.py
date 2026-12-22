"""Balance, total and analysis calculations. Everything is expressed in the base currency."""

from collections import defaultdict
from dataclasses import dataclass, field
import datetime as dt
from decimal import Decimal

from sqlalchemy import BigInteger, func, select, type_coerce
from sqlalchemy.orm import Session

from ..db import MONEY_SCALE
from ..models import Account, Budget, Category, Recurring, Transaction
from .converter import Converter
from .dates import TIMES_PER_MONTH, add_months, advance_date, days_in_month, month_key, month_range

ZERO = Decimal(0)

def _alert(level: str, code: str, text: str, **params: str) -> dict:
    """`text` is English; `code` + `params` let clients render it in their own language."""
    return {"level": level, "code": code, "text": text, "params": params}


# ---------------------------------------------------------------- balances
def balances(db: Session) -> dict[int, Decimal]:
    """Current balance of each account, in its own currency."""
    res: dict[int, Decimal] = {c.id: c.initial_balance for c in db.scalars(select(Account))}
    raw = type_coerce(Transaction.amount, BigInteger)
    raw_dest = type_coerce(Transaction.destination_amount, BigInteger)

    for account_id, type, total in db.execute(
        select(Transaction.account_id, Transaction.type, func.sum(raw)).group_by(Transaction.account_id, Transaction.type)
    ):
        v = Decimal(total) / MONEY_SCALE
        res[account_id] = res.get(account_id, ZERO) + (v if type == "income" else -v)

    for account_id, total in db.execute(
        select(Transaction.destination_account_id, func.sum(raw_dest))
        .where(Transaction.type == "transfer")
        .group_by(Transaction.destination_account_id)
    ):
        res[account_id] = res.get(account_id, ZERO) + Decimal(total) / MONEY_SCALE
    return res


def net_worth(db: Session, conv: Converter, bal: dict[int, Decimal] | None = None) -> Decimal:
    bal = bal if bal is not None else balances(db)
    total = ZERO
    for c in db.scalars(select(Account).where(Account.include_in_total.is_(True))):
        total += conv.to_base(bal.get(c.id, ZERO), c.currency_code)
    return total


def net_worth_history(db: Session, conv: Converter, months: int, today: dt.date) -> list[dict]:
    """Month-end net worth, rebuilt from the account balances and every transaction up to each month end.

    Each point is valued two ways: with the exchange rates in effect at that date (`net_worth`), and with
    today's rates (`net_worth_current_rates`). The gap between the two lines is the effect of currency moves.
    The series starts at the first month with activity (at most `months` months back).
    """
    accounts = {a.id: a for a in db.scalars(select(Account).where(Account.include_in_total.is_(True)))}
    balance = {a.id: a.initial_balance for a in accounts.values()}
    txs = list(
        db.scalars(select(Transaction).where(Transaction.date <= today).order_by(Transaction.date, Transaction.id))
    )
    current = today.replace(day=1)
    first = max(txs[0].date.replace(day=1) if txs else current, add_months(current, -(max(months, 1) - 1)))

    def apply(tx: Transaction) -> None:
        if tx.type == "transfer":
            if tx.account_id in balance:
                balance[tx.account_id] -= tx.amount
            if tx.destination_account_id in balance and tx.destination_amount is not None:
                balance[tx.destination_account_id] += tx.destination_amount
        elif tx.account_id in balance:
            balance[tx.account_id] += tx.amount if tx.type == "income" else -tx.amount

    points, i, month = [], 0, first
    while month <= current:
        end = min(month_range(month)[1], today)
        while i < len(txs) and txs[i].date <= end:
            apply(txs[i])
            i += 1
        by_currency: dict[str, Decimal] = defaultdict(lambda: ZERO)
        at_current_rates = ZERO
        for account_id, amount in balance.items():
            code = accounts[account_id].currency_code
            by_currency[code] += conv.to_base(amount, code, end)
            at_current_rates += conv.to_base(amount, code)
        points.append(
            {
                "month": month_key(month),
                "net_worth": sum(by_currency.values(), ZERO),
                "net_worth_current_rates": at_current_rates,
                "by_currency": dict(by_currency),
            }
        )
        month = add_months(month, 1)
    return points


def base_value(m: Transaction, conv: Converter, currencies: dict[int, str]) -> Decimal:
    return conv.to_base(m.amount, currencies.get(m.account_id, conv.base), m.date)


def currencies_by_account(db: Session) -> dict[int, str]:
    return dict(db.execute(select(Account.id, Account.currency_code)).all())


# ---------------------------------------------------------------- flows
@dataclass
class Totals:
    income: Decimal = ZERO
    expenses: Decimal = ZERO
    recurring_expenses: Decimal = ZERO
    by_category: dict[int, Decimal] = field(default_factory=lambda: defaultdict(lambda: ZERO))
    by_day: dict[dt.date, Decimal] = field(default_factory=lambda: defaultdict(lambda: ZERO))
    transactions: int = 0

    @property
    def savings(self) -> Decimal:
        return self.income - self.expenses


class Analyzer:
    """Loads the flows (income/expenses) once and answers questions about them."""

    def __init__(self, db: Session, today: dt.date | None = None):
        self.db = db
        self.today = today or dt.date.today()
        self.conv = Converter(db)
        self.currencies = currencies_by_account(db)
        self.categories = {c.id: c for c in db.scalars(select(Category))}
        excluded = {c.id for c in self.categories.values() if c.exclude_from_analysis}

        self.by_month: dict[str, Totals] = defaultdict(Totals)
        q = select(Transaction).where(Transaction.type.in_(("expense", "income")))
        for m in self.db.scalars(q):
            if m.category_id in excluded:
                continue
            v = base_value(m, self.conv, self.currencies)
            t = self.by_month[month_key(m.date)]
            t.transactions += 1
            if m.type == "income":
                t.income += v
            else:
                t.expenses += v
                t.by_category[m.category_id] += v
                t.by_day[m.date] += v
                if m.recurring_id is not None:
                    t.recurring_expenses += v

    def month(self, first: dt.date) -> Totals:
        return self.by_month.get(month_key(first), Totals())

    def previous_months_with_data(self, first: dt.date, n: int) -> list[Totals]:
        """Up to n complete months before `first` that have transactions."""
        res = []
        for i in range(1, 25):
            t = self.by_month.get(month_key(add_months(first, -i)))
            if t and t.transactions:
                res.append(t)
                if len(res) == n:
                    break
        return res

    # ------------------------------------------------ trend
    def trend(self, until: dt.date, n: int = 12) -> list[dict]:
        out = []
        for i in range(n - 1, -1, -1):
            k = month_key(add_months(until, -i))
            t = self.by_month.get(k, Totals())
            out.append({"month": k, "income": t.income, "expenses": t.expenses, "savings": t.savings})
        return out

    # ------------------------------------------------ categories
    def month_categories(self, first: dt.date) -> list[dict]:
        t = self.month(first)
        prev = self.month(add_months(first, -1))
        previous = self.previous_months_with_data(first, 3)
        out = []
        for cid, v in sorted(t.by_category.items(), key=lambda x: x[1], reverse=True):
            c = self.categories.get(cid)
            avg = sum((p.by_category.get(cid, ZERO) for p in previous), ZERO) / len(previous) if previous else None
            out.append(
                {
                    "category_id": cid,
                    "name": c.name if c else "No category",
                    "color": c.color if c else "#888888",
                    "icon": c.icon if c else "",
                    "total": v,
                    "percentage": float(v / t.expenses * 100) if t.expenses else 0.0,
                    "previous_month": prev.by_category.get(cid, ZERO),
                    "avg_3m": avg,
                }
            )
        return out

    def daily_expenses(self, first: dt.date) -> list[dict]:
        """Spending per day of the month and cumulative (for the pace chart)."""
        t = self.month(first)
        cum, out = ZERO, []
        for d in range(1, days_in_month(first) + 1):
            f = first.replace(day=d)
            if f > self.today:
                break
            v = t.by_day.get(f, ZERO)
            cum += v
            out.append({"day": d, "expense": v, "cumulative": cum})
        return out

    # ------------------------------------------------ projection
    def active_recurring(self) -> list[Recurring]:
        return list(self.db.scalars(select(Recurring).where(Recurring.active.is_(True))))

    def recurring_monthly_base(self, r: Recurring) -> Decimal:
        v = self.conv.to_base(r.amount, self.currencies.get(r.account_id, self.conv.base))
        return v * Decimal(str(TIMES_PER_MONTH.get(r.frequency, 1)))

    def projection(self) -> dict:
        today = self.today
        first = today.replace(day=1)
        _, last = month_range(first)
        n_days = days_in_month(first)
        elapsed = today.day
        remaining = n_days - elapsed
        t = self.month(first)

        # Recurring items still due this month (already known, no need to estimate them).
        pend_expense = pend_income = ZERO
        recurring = self.active_recurring()
        for r in recurring:
            f = r.next_date
            while f <= last:
                if f >= first:
                    v = self.conv.to_base(r.amount, self.currencies.get(r.account_id, self.conv.base))
                    if r.type == "expense":
                        pend_expense += v
                    else:
                        pend_income += v
                f = advance_date(f, r.frequency)

        # Pace of "variable" spending (not counting already-paid recurring items).
        variable = t.expenses - t.recurring_expenses
        pace_daily = variable / elapsed if elapsed else ZERO
        proj_month = t.expenses + pend_expense + pace_daily * remaining
        proj_simple = (t.expenses / elapsed * n_days) if elapsed else ZERO

        previous = self.previous_months_with_data(first, 6)
        avg3 = previous[:3]
        expense_avg = sum((p.expenses for p in avg3), ZERO) / len(avg3) if avg3 else None
        income_avg = sum((p.income for p in avg3), ZERO) / len(avg3) if avg3 else None
        expense_avg6 = sum((p.expenses for p in previous), ZERO) / len(previous) if previous else None

        # Linear trend (least squares) of spending over previous months.
        pending = None
        if len(previous) >= 3:
            ys = [float(p.expenses) for p in reversed(previous)]
            xs = list(range(len(ys)))
            mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
            den = sum((x - mx) ** 2 for x in xs)
            pending = Decimal(str(sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den)) if den else None

        # Expected monthly flow: historical average; if there is no history, the projected current month.
        expense_expected = expense_avg if expense_avg is not None else proj_month
        income_expected = income_avg if income_avg is not None else (t.income + pend_income)
        net = income_expected - expense_expected

        pat = net_worth(self.db, self.conv)
        series = []
        for i in range(0, 13):
            series.append({"month": month_key(add_months(first, i)), "net_worth": pat + net * i})

        runway = (pat / expense_expected) if expense_expected > 0 else None

        # Projection by category (current month pace vs average).
        cats = []
        for c in self.month_categories(first):
            proj = c["total"] / elapsed * n_days if elapsed else c["total"]
            cats.append({**c, "projected": proj})

        commitments_expense = sum(
            (self.recurring_monthly_base(r) for r in recurring if r.type == "expense"), ZERO
        )
        commitments_income = sum(
            (self.recurring_monthly_base(r) for r in recurring if r.type == "income"), ZERO
        )

        alerts = self._alerts(t, proj_month, expense_avg, cats, elapsed, net, runway)

        return {
            "month": month_key(first),
            "days_in_month": n_days,
            "days_elapsed": elapsed,
            "spent": t.expenses,
            "earned": t.income,
            "pending_recurring_expenses": pend_expense,
            "pending_recurring_income": pend_income,
            "variable_daily_pace": pace_daily,
            "projected_month_end": proj_month,
            "simple_projection": proj_simple,
            "avg_expenses_3m": expense_avg,
            "avg_expenses_6m": expense_avg6,
            "avg_income_3m": income_avg,
            "months_with_history": len(previous),
            "monthly_trend": pending,
            "expected_monthly_expenses": expense_expected,
            "expected_monthly_income": income_expected,
            "expected_monthly_savings": net,
            "expenses_12_months": expense_expected * 12,
            "savings_12_months": net * 12,
            "current_net_worth": pat,
            "months_of_runway": runway,
            "monthly_expense_commitments": commitments_expense,
            "monthly_income_commitments": commitments_income,
            "net_worth_series": series,
            "categories": cats,
            "alerts": alerts,
        }

    def _alerts(self, t, proj_month, expense_avg, cats, elapsed, net, runway) -> list[dict]:
        out = []
        if expense_avg and elapsed >= 5:
            d = (proj_month - expense_avg) / expense_avg
            if d > Decimal("0.1"):
                out.append(_alert("warning", "over_average", f"You're on track to spend {d * 100:.0f}% more than your monthly average.", pct=f"{d * 100:.0f}"))
            elif d < Decimal("-0.1"):
                out.append(_alert("good", "under_average", f"You're on track to spend {-d * 100:.0f}% less than your monthly average.", pct=f"{-d * 100:.0f}"))
        for c in cats:
            avg = c["avg_3m"]
            if not avg or not expense_avg or elapsed < 7:
                continue
            # Only warn if it grows >30% and the difference is relevant (>3% of monthly spending).
            if c["projected"] > avg * Decimal("1.3") and c["projected"] - avg > expense_avg * Decimal("0.03"):
                pct = f"{c['projected'] / avg * 100 - 100:.0f}"
                out.append(
                    _alert("warning", "category_over_average", f"{c['name']}: at this pace you'll spend {pct}% more than your average.", name=c["name"], pct=pct)
                )
        if cats:
            top = cats[0]
            out.append(_alert("info", "top_category", f"Your biggest expense this month is {top['name']} ({top['percentage']:.0f}% of the total).", name=top["name"], pct=f"{top['percentage']:.0f}"))
        if net < 0:
            out.append(_alert("warning", "negative_flow", "At the current pace you spend more than you earn: your net worth will keep falling."))
        if runway is not None and runway < 3:
            out.append(_alert("warning", "low_runway", f"Your current money covers only {runway:.1f} months of expenses.", months=f"{runway:.1f}"))
        for p in self.budget_statuses(self.today.replace(day=1)):
            if p["status"] == "exceeded":
                out.append(_alert("warning", "budget_exceeded", f"You exceeded the budget for {p['category']}.", name=p["category"]))
            elif p["status"] == "on_track_to_exceed":
                out.append(_alert("warning", "budget_on_track_to_exceed", f"You're on track to exceed the budget for {p['category']}.", name=p["category"]))
        return out

    # ------------------------------------------------ budgets
    def budget_statuses(self, first: dt.date) -> list[dict]:
        t = self.month(first)
        is_current = first == self.today.replace(day=1)
        n_days = days_in_month(first)
        elapsed = self.today.day if is_current else n_days
        out = []
        for p in self.db.scalars(select(Budget)):
            c = self.categories.get(p.category_id)
            spent = t.by_category.get(p.category_id, ZERO)
            proj = spent / elapsed * n_days if elapsed else spent
            pct = float(spent / p.monthly_amount * 100) if p.monthly_amount else 0.0
            if spent > p.monthly_amount:
                status = "exceeded"
            elif is_current and proj > p.monthly_amount and elapsed >= 5:
                status = "on_track_to_exceed"
            elif pct >= 80:
                status = "near_limit"
            else:
                status = "ok"
            out.append(
                {
                    "id": p.id,
                    "category_id": p.category_id,
                    "category": c.name if c else "?",
                    "color": c.color if c else "#888888",
                    "limit": p.monthly_amount,
                    "spent": spent,
                    "projected": proj,
                    "percentage": pct,
                    "status": status,
                }
            )
        return sorted(out, key=lambda x: -x["percentage"])
