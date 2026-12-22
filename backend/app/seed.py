"""Initial data: default currencies and categories (all editable later)."""

import datetime as dt
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Category, Config, Currency, ExchangeRate

CURRENCIES = [
    # code, name, symbol, rate relative to USD (approximate: adjust it in the app)
    ("USD", "US dollar", "$", None),
    ("EUR", "Euro", "€", "0.92"),
    ("CUP", "Cuban peso", "₱", "400"),
]

CATEGORIES = [
    ("Food", "expense", "#f2994a", "🍽️"),
    ("Transport", "expense", "#2d9cdb", "🚌"),
    ("Home & utilities", "expense", "#9b51e0", "🏠"),
    ("Health", "expense", "#eb5757", "💊"),
    ("Clothing", "expense", "#e2b93b", "👕"),
    ("Entertainment", "expense", "#27ae60", "🎉"),
    ("Communications", "expense", "#56ccf2", "📱"),
    ("Education", "expense", "#6d5dfc", "📚"),
    ("Gifts", "expense", "#ff7eb6", "🎁"),
    ("Other expenses", "expense", "#828282", "📦"),
    ("Salary", "income", "#219653", "💼"),
    ("Remittance", "income", "#6fcf97", "✉️"),
    ("Sales & extras", "income", "#bb6bd9", "🛒"),
    ("Other income", "income", "#4f4f4f", "➕"),
]


def seed_defaults(db: Session) -> None:
    if db.scalar(select(Currency.code).limit(1)):
        return
    db.add(Config(key="base_currency", value="USD"))
    today = dt.date.today()
    for code, name, symbol, rate in CURRENCIES:
        m = Currency(code=code, name=name, symbol=symbol)
        if rate:
            m.rates.append(ExchangeRate(date=today, rate=Decimal(rate)))
        db.add(m)
    for name, type, color, icon in CATEGORIES:
        db.add(Category(name=name, type=type, color=color, icon=icon))
    db.commit()
