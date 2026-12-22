"""Backup (JSON export/import) and CSV export."""

import csv
import io
import datetime as dt

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..legacy import convert_legacy_backup
from ..models import Account, Budget, Category, Config, Currency, ExchangeRate, Recurring, Rule, Transaction
from ..services.converter import Converter
from ..services.finance import base_value, currencies_by_account

router = APIRouter(prefix="/data", tags=["data"])

# Insertion order respecting foreign keys.
TABLES = [Config, Currency, ExchangeRate, Account, Category, Rule, Recurring, Transaction, Budget]


def _row(obj) -> dict:
    out = {}
    for col in obj.__table__.columns:
        v = getattr(obj, col.key)
        if isinstance(v, (dt.date, dt.datetime)):
            v = v.isoformat()
        elif v is not None and not isinstance(v, (bool, int, str)):
            v = str(v)  # Decimal -> exact text
        out[col.key] = v
    return out


@router.get("/export")
def export_backup(db: Session = Depends(get_db)):
    data = {"version": 2, "exported_at": dt.datetime.now().isoformat()}
    for t in TABLES:
        data[t.__tablename__] = [_row(o) for o in db.scalars(select(t))]
    return data


@router.post("/import")
def import_backup(data: dict, db: Session = Depends(get_db)):
    """Replaces ALL data with the backup's."""
    if data.get("version") == 1 and "movimientos" in data:  # backup made before the English rename
        data = convert_legacy_backup(data)
    if data.get("version") != 2 or "transactions" not in data:
        raise HTTPException(422, "The file is not a valid backup")
    try:
        for t in reversed(TABLES):
            db.execute(delete(t))
        for t in TABLES:
            cols = t.__table__.columns
            for row in data.get(t.__tablename__, []):
                vals = {}
                for col in cols:
                    if col.key not in row:
                        continue
                    v = row[col.key]
                    if v is not None and col.key in ("date", "next_date"):
                        v = dt.date.fromisoformat(v)
                    elif v is not None and col.key in ("created_at", "created_at"):
                        v = dt.datetime.fromisoformat(v)
                    vals[col.key] = v
                db.add(t(**vals))
            db.flush()
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(422, f"Could not import: {e}") from e
    return {"ok": True, "transactions": len(data["transactions"])}


@router.get("/transactions.csv")
def export_csv(db: Session = Depends(get_db)):
    conv, currencies = Converter(db), currencies_by_account(db)
    accounts = {c.id: c for c in db.scalars(select(Account))}
    cats = {c.id: c.name for c in db.scalars(select(Category))}
    buf = io.StringIO()
    buf.write("﻿")  # BOM so Excel reads accents correctly
    w = csv.writer(buf)
    w.writerow(
        ["date", "type", "account", "currency", "amount", "category", "destination_account", "destination_amount",
         f"value_{conv.base}", "note"]
    )
    for m in db.scalars(select(Transaction).order_by(Transaction.date, Transaction.id)):
        c, d = accounts.get(m.account_id), accounts.get(m.destination_account_id)
        w.writerow([
            m.date.isoformat(), m.type, c.name if c else "", c.currency_code if c else "", m.amount,
            cats.get(m.category_id, ""), d.name if d else "", m.destination_amount or "",
            "" if m.type == "transfer" else round(base_value(m, conv, currencies), 2), m.note,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="transactions-{dt.date.today()}.csv"'},
    )


@router.delete("/all", status_code=204)
def remove_all(db: Session = Depends(get_db)):
    """Deletes all data and returns to the initial configuration."""
    from ..seed import seed_defaults

    for t in reversed(TABLES):
        db.execute(delete(t))
    db.commit()
    seed_defaults(db)
