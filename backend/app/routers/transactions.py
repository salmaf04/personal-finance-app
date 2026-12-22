import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Account, Category, Transaction
from ..schemas import TransactionIn, TransactionOut, TransactionsPage
from ..services.converter import Converter
from ..services.rules import match_category
from ..services.finance import base_value, currencies_by_account

router = APIRouter(prefix="/transactions", tags=["transactions"])


def _validar(db: Session, data: TransactionIn) -> None:
    source = db.get(Account, data.account_id)
    if not source:
        raise HTTPException(422, "Account not found")
    if data.type == "transfer":
        destination = db.get(Account, data.destination_account_id)
        if not destination:
            raise HTTPException(422, "Destination account not found")
        if data.destination_amount is None:
            if destination.currency_code != source.currency_code:
                conv = Converter(db)
                data.destination_amount = conv.convert(
                    data.amount, source.currency_code, destination.currency_code, data.date
                ).quantize(Decimal("0.01"))
            else:
                data.destination_amount = data.amount
    else:
        if data.category_id is None:  # no category given: try the auto-categorization rules
            data.category_id = match_category(db, data.note, data.type)
            if data.category_id is None:
                raise HTTPException(422, "Expenses and income need a category")
        cat = db.get(Category, data.category_id)
        if not cat:
            raise HTTPException(422, "Category not found")
        if cat.type != data.type:
            raise HTTPException(422, f"Category '{cat.name}' is of type {cat.type}")


def _out(m: Transaction, conv: Converter, currencies: dict[int, str]) -> TransactionOut:
    o = TransactionOut.model_validate(m)
    o.base_value = base_value(m, conv, currencies)
    return o


@router.get("", response_model=TransactionsPage)
def list_all(
    since: dt.date | None = None,
    until: dt.date | None = None,
    account_id: int | None = None,
    category_id: int | None = None,
    type: str | None = None,
    q: str | None = None,
    limit: int = Query(100, le=1000),
    offset: int = 0,
    db: Session = Depends(get_db),
):
    filters = []
    if since:
        filters.append(Transaction.date >= since)
    if until:
        filters.append(Transaction.date <= until)
    if account_id:
        filters.append(or_(Transaction.account_id == account_id, Transaction.destination_account_id == account_id))
    if category_id:
        filters.append(Transaction.category_id == category_id)
    if type:
        filters.append(Transaction.type == type)
    if q:
        filters.append(Transaction.note.ilike(f"%{q}%"))

    conv, currencies = Converter(db), currencies_by_account(db)
    all_txns = db.scalars(select(Transaction).where(*filters)).all()
    income_total = sum((base_value(m, conv, currencies) for m in all_txns if m.type == "income"), Decimal(0))
    expense_total = sum((base_value(m, conv, currencies) for m in all_txns if m.type == "expense"), Decimal(0))

    items = db.scalars(
        select(Transaction)
        .where(*filters)
        .order_by(Transaction.date.desc(), Transaction.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    total = db.scalar(select(func.count()).select_from(Transaction).where(*filters))
    return TransactionsPage(
        items=[_out(m, conv, currencies) for m in items], total=total, total_income_base=income_total, total_expenses_base=expense_total
    )


@router.post("", response_model=TransactionOut, status_code=201)
def create(data: TransactionIn, db: Session = Depends(get_db)):
    _validar(db, data)
    m = Transaction(**data.model_dump())
    db.add(m)
    db.commit()
    db.refresh(m)
    return _out(m, Converter(db), currencies_by_account(db))


@router.put("/{txn_id}", response_model=TransactionOut)
def edit(txn_id: int, data: TransactionIn, db: Session = Depends(get_db)):
    m = db.get(Transaction, txn_id)
    if not m:
        raise HTTPException(404, "Transaction not found")
    _validar(db, data)
    for k, v in data.model_dump().items():
        setattr(m, k, v)
    db.commit()
    return _out(m, Converter(db), currencies_by_account(db))


@router.delete("/{txn_id}", status_code=204)
def remove(txn_id: int, db: Session = Depends(get_db)):
    m = db.get(Transaction, txn_id)
    if not m:
        raise HTTPException(404, "Transaction not found")
    db.delete(m)
    db.commit()
