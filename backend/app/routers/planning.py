"""Budgets by category and recurring transactions."""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Account, Budget, Category, Recurring, Transaction
from ..schemas import (
    TransactionOut,
    BudgetStatus,
    BudgetIn,
    BudgetOut,
    RecurringIn,
    RecurringOut,
    RecordRecurringIn,
)
from ..services.dates import advance_date, parse_month
from ..services.finance import Analyzer

router = APIRouter(tags=["planning"])


# ---------------------------------------------------------------- budgets
@router.get("/budgets", response_model=list[BudgetOut])
def list_budgets(db: Session = Depends(get_db)):
    return db.scalars(select(Budget)).all()


@router.get("/budgets/status", response_model=list[BudgetStatus])
def budget_status(month: str | None = None, db: Session = Depends(get_db)):
    a = Analyzer(db)
    first = parse_month(month) if month else a.today.replace(day=1)
    return a.budget_statuses(first)


@router.put("/budgets", response_model=BudgetOut)
def save_budget(data: BudgetIn, db: Session = Depends(get_db)):
    """Creates or updates the budget for an expense category."""
    cat = db.get(Category, data.category_id)
    if not cat or cat.type != "expense":
        raise HTTPException(422, "Choose an expense category")
    p = db.scalar(select(Budget).where(Budget.category_id == data.category_id))
    if p:
        p.monthly_amount = data.monthly_amount
    else:
        p = Budget(**data.model_dump())
        db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/budgets/{budget_id}", status_code=204)
def remove_budget(budget_id: int, db: Session = Depends(get_db)):
    p = db.get(Budget, budget_id)
    if not p:
        raise HTTPException(404, "Budget not found")
    db.delete(p)
    db.commit()


# ---------------------------------------------------------------- recurring
def _rec_out(r: Recurring, a: Analyzer) -> RecurringOut:
    o = RecurringOut.model_validate(r)
    o.base_monthly_amount = a.recurring_monthly_base(r)
    return o


def _validar_rec(db: Session, data: RecurringIn) -> None:
    if not db.get(Account, data.account_id):
        raise HTTPException(422, "Account not found")
    cat = db.get(Category, data.category_id)
    if not cat or cat.type != data.type:
        raise HTTPException(422, "The category does not match the type")


def _get_rec(db: Session, recurring_id: int) -> Recurring:
    r = db.get(Recurring, recurring_id)
    if not r:
        raise HTTPException(404, "Recurring item not found")
    return r


@router.get("/recurring", response_model=list[RecurringOut])
def list_recurring(db: Session = Depends(get_db)):
    a = Analyzer(db)
    rs = db.scalars(select(Recurring).order_by(Recurring.active.desc(), Recurring.next_date)).all()
    return [_rec_out(r, a) for r in rs]


@router.get("/recurring/pending", response_model=list[RecurringOut])
def pending(db: Session = Depends(get_db)):
    """Active recurring items whose next date has arrived and haven't been recorded yet."""
    a = Analyzer(db)
    rs = db.scalars(
        select(Recurring)
        .where(Recurring.active.is_(True), Recurring.next_date <= dt.date.today())
        .order_by(Recurring.next_date)
    ).all()
    return [_rec_out(r, a) for r in rs]


@router.post("/recurring", response_model=RecurringOut, status_code=201)
def create_recurring(data: RecurringIn, db: Session = Depends(get_db)):
    _validar_rec(db, data)
    r = Recurring(**data.model_dump())
    db.add(r)
    db.commit()
    db.refresh(r)
    return _rec_out(r, Analyzer(db))


@router.put("/recurring/{recurring_id}", response_model=RecurringOut)
def edit_recurring(recurring_id: int, data: RecurringIn, db: Session = Depends(get_db)):
    r = _get_rec(db, recurring_id)
    _validar_rec(db, data)
    for k, v in data.model_dump().items():
        setattr(r, k, v)
    db.commit()
    return _rec_out(r, Analyzer(db))


@router.delete("/recurring/{recurring_id}", status_code=204)
def remove_recurring(recurring_id: int, db: Session = Depends(get_db)):
    db.delete(_get_rec(db, recurring_id))
    db.commit()


@router.post("/recurring/{recurring_id}/record", response_model=TransactionOut)
def record(recurring_id: int, data: RecordRecurringIn, db: Session = Depends(get_db)):
    """Records the pending occurrence as a real transaction and advances the next date."""
    r = _get_rec(db, recurring_id)
    m = Transaction(
        type=r.type,
        date=data.date or r.next_date,
        account_id=r.account_id,
        category_id=r.category_id,
        amount=data.amount or r.amount,
        note=r.name,
        recurring_id=r.id,
    )
    db.add(m)
    r.next_date = advance_date(r.next_date, r.frequency)
    db.commit()
    db.refresh(m)
    return TransactionOut.model_validate(m)


@router.post("/recurring/{recurring_id}/skip", response_model=RecurringOut)
def skip(recurring_id: int, db: Session = Depends(get_db)):
    """Skips the pending occurrence (not paid/received this time)."""
    r = _get_rec(db, recurring_id)
    r.next_date = advance_date(r.next_date, r.frequency)
    db.commit()
    return _rec_out(r, Analyzer(db))
