import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Account, Category, Currency, Transaction
from ..schemas import AccountIn, AccountOut, BalanceAdjustmentIn, TransactionOut
from ..services.converter import Converter
from ..services.finance import balances

router = APIRouter(prefix="/accounts", tags=["accounts"])


def _out(c: Account, bal: dict[int, Decimal], conv: Converter, n: int) -> AccountOut:
    s = bal.get(c.id, c.initial_balance)
    out = AccountOut.model_validate(c)
    out.balance = s
    out.base_balance = conv.to_base(s, c.currency_code)
    out.transaction_count = n
    return out


def _counts(db: Session) -> dict[int, int]:
    res: dict[int, int] = {}
    for col in (Transaction.account_id, Transaction.destination_account_id):
        for cid, n in db.execute(select(col, func.count()).where(col.is_not(None)).group_by(col)):
            res[cid] = res.get(cid, 0) + n
    return res


def _get(db: Session, account_id: int) -> Account:
    c = db.get(Account, account_id)
    if not c:
        raise HTTPException(404, "Account not found")
    return c


@router.get("", response_model=list[AccountOut])
def list_all(include_archived: bool = True, db: Session = Depends(get_db)):
    q = select(Account).order_by(Account.archived, Account.sort_order, Account.id)
    if not include_archived:
        q = q.where(Account.archived.is_(False))
    bal, conv, cnt = balances(db), Converter(db), _counts(db)
    return [_out(c, bal, conv, cnt.get(c.id, 0)) for c in db.scalars(q)]


@router.post("", response_model=AccountOut, status_code=201)
def create(data: AccountIn, db: Session = Depends(get_db)):
    if not db.get(Currency, data.currency_code):
        raise HTTPException(422, "Unknown currency")
    c = Account(**data.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return _out(c, balances(db), Converter(db), 0)


@router.put("/{account_id}", response_model=AccountOut)
def edit(account_id: int, data: AccountIn, db: Session = Depends(get_db)):
    c = _get(db, account_id)
    if data.currency_code != c.currency_code:
        if _counts(db).get(c.id):
            raise HTTPException(409, "Cannot change the currency of an account that has transactions")
        if not db.get(Currency, data.currency_code):
            raise HTTPException(422, "Unknown currency")
    for k, v in data.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return _out(c, balances(db), Converter(db), _counts(db).get(c.id, 0))


@router.delete("/{account_id}", status_code=204)
def remove(account_id: int, db: Session = Depends(get_db)):
    """Deletes the account and all its transactions (including transfers)."""
    c = _get(db, account_id)
    for m in db.scalars(
        select(Transaction).where(or_(Transaction.account_id == c.id, Transaction.destination_account_id == c.id))
    ):
        db.delete(m)
    db.delete(c)
    db.commit()


@router.post("/{account_id}/adjust", response_model=TransactionOut | None)
def adjust_balance(account_id: int, data: BalanceAdjustmentIn, db: Session = Depends(get_db)):
    """Creates an adjustment transaction so the balance matches the real one."""
    c = _get(db, account_id)
    current = balances(db).get(c.id, c.initial_balance)
    diff = (data.actual_balance - current).quantize(Decimal("0.0001"))
    if diff == 0:
        return None
    type = "income" if diff > 0 else "expense"
    cat = db.scalar(select(Category).where(Category.name == "Balance adjustment", Category.type == type))
    if not cat:
        cat = Category(name="Balance adjustment", type=type, color="#9e9e9e", icon="⚖️", exclude_from_analysis=True)
        db.add(cat)
        db.flush()
    m = Transaction(
        type=type,
        date=data.date or dt.date.today(),
        account_id=c.id,
        amount=abs(diff),
        category_id=cat.id,
        note="Balance adjustment",
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return TransactionOut.model_validate(m)
