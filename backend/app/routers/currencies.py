import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Account, Config, Currency, ExchangeRate
from ..schemas import ConfigIn, ConfigOut, CurrencyIn, CurrencyOut, CurrencyUpdate, RateIn, RateOut
from ..services.converter import Converter, base_currency

router = APIRouter(tags=["currencies"])


def _currency_out(m: Currency, base: str) -> CurrencyOut:
    latest = m.rates[-1] if m.rates else None
    return CurrencyOut(
        code=m.code,
        name=m.name,
        symbol=m.symbol,
        is_base=m.code == base,
        current_rate=Decimal(1) if m.code == base else (latest.rate if latest else Decimal(1)),
        rate_date=latest.date if latest else None,
    )


def _get(db: Session, code: str) -> Currency:
    m = db.get(Currency, code.upper())
    if not m:
        raise HTTPException(404, "Currency not found")
    return m


@router.get("/config", response_model=ConfigOut)
def get_config(db: Session = Depends(get_db)):
    return ConfigOut(base_currency=base_currency(db))


@router.put("/config", response_model=ConfigOut)
def set_config(data: ConfigIn, db: Session = Depends(get_db)):
    new = _get(db, data.base_currency).code
    old = base_currency(db)
    if new != old:
        change_base_currency(db, old, new)
    db.commit()
    return ConfigOut(base_currency=new)


def change_base_currency(db: Session, old: str, new: str) -> None:
    """Re-expresses the whole rate history relative to the new base currency.

    For each date on which any rate is recorded:
        rate_new(X, f) = rate_old(X, f) / rate_old(new, f)
    """
    conv = Converter(db)
    dates_new = conv.dates_of(new) or [dt.date.today()]
    rows: list[ExchangeRate] = []
    for m in db.scalars(select(Currency)):
        if m.code == new:
            continue
        dates = sorted(set(conv.dates_of(m.code)) | set(dates_new))
        for f in dates:
            rows.append(
                ExchangeRate(currency_code=m.code, date=f, rate=conv.rate(m.code, f) / conv.rate(new, f))
            )
    db.execute(delete(ExchangeRate))
    db.add_all(rows)
    cfg = db.get(Config, "base_currency") or Config(key="base_currency")
    cfg.value = new
    db.add(cfg)


@router.get("/currencies", response_model=list[CurrencyOut])
def list_all(db: Session = Depends(get_db)):
    base = base_currency(db)
    currencies = db.scalars(select(Currency).order_by(Currency.code)).all()
    return sorted((_currency_out(m, base) for m in currencies), key=lambda x: (not x.is_base, x.code))


@router.post("/currencies", response_model=CurrencyOut, status_code=201)
def create(data: CurrencyIn, db: Session = Depends(get_db)):
    code = data.code.strip().upper()
    if db.get(Currency, code):
        raise HTTPException(409, "That currency already exists")
    base = base_currency(db)
    if code != base and data.rate is None:
        raise HTTPException(422, "Provide the exchange rate relative to the base currency")
    m = Currency(code=code, name=data.name, symbol=data.symbol)
    db.add(m)
    if code != base:
        m.rates.append(ExchangeRate(date=dt.date.today(), rate=data.rate))
    db.commit()
    db.refresh(m)
    return _currency_out(m, base)


@router.patch("/currencies/{code}", response_model=CurrencyOut)
def edit(code: str, data: CurrencyUpdate, db: Session = Depends(get_db)):
    m = _get(db, code)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    db.commit()
    return _currency_out(m, base_currency(db))


@router.delete("/currencies/{code}", status_code=204)
def remove(code: str, db: Session = Depends(get_db)):
    m = _get(db, code)
    if m.code == base_currency(db):
        raise HTTPException(409, "You can't delete the base currency")
    if db.scalar(select(Account.id).where(Account.currency_code == m.code).limit(1)):
        raise HTTPException(409, "There are accounts using this currency")
    db.delete(m)
    db.commit()


@router.get("/currencies/{code}/rates", response_model=list[RateOut])
def rates(code: str, db: Session = Depends(get_db)):
    m = _get(db, code)
    return list(reversed(m.rates))


@router.post("/currencies/{code}/rates", response_model=RateOut, status_code=201)
def add_rate(code: str, data: RateIn, db: Session = Depends(get_db)):
    """Records the rate for a date. If one already exists for that day, it is replaced."""
    m = _get(db, code)
    if m.code == base_currency(db):
        raise HTTPException(409, "The base currency is always worth 1")
    t = db.scalar(select(ExchangeRate).where(ExchangeRate.currency_code == m.code, ExchangeRate.date == data.date))
    if t:
        t.rate = data.rate
    else:
        t = ExchangeRate(currency_code=m.code, date=data.date, rate=data.rate)
        db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/rates/{rate_id}", status_code=204)
def remove_rate(rate_id: int, db: Session = Depends(get_db)):
    t = db.get(ExchangeRate, rate_id)
    if not t:
        raise HTTPException(404, "Rate not found")
    n = len(db.scalars(select(ExchangeRate.id).where(ExchangeRate.currency_code == t.currency_code)).all())
    if n <= 1:
        raise HTTPException(409, "A currency must have at least one rate")
    db.delete(t)
    db.commit()
