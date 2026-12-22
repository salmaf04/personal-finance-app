import datetime as dt
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, ExactDecimal, Money


class Config(Base):
    """Key/value settings (e.g. the base currency)."""

    __tablename__ = "config"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class Currency(Base):
    __tablename__ = "currencies"
    code: Mapped[str] = mapped_column(String(10), primary_key=True)
    name: Mapped[str] = mapped_column(String(60), default="")
    symbol: Mapped[str] = mapped_column(String(8), default="")

    rates: Mapped[list["ExchangeRate"]] = relationship(
        back_populates="currency", cascade="all, delete-orphan", order_by="ExchangeRate.date"
    )


class ExchangeRate(Base):
    """Rate history: `rate` = units of the currency per 1 unit of the base currency."""

    __tablename__ = "exchange_rates"
    __table_args__ = (UniqueConstraint("currency_code", "date"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    currency_code: Mapped[str] = mapped_column(ForeignKey("currencies.code", ondelete="CASCADE"), index=True)
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    rate: Mapped[Decimal] = mapped_column(ExactDecimal)

    currency: Mapped[Currency] = relationship(back_populates="rates")


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    type: Mapped[str] = mapped_column(String(20), default="cash")  # cash|bank|card|savings|investment|other
    currency_code: Mapped[str] = mapped_column(ForeignKey("currencies.code"))
    initial_balance: Mapped[Decimal] = mapped_column(Money, default=Decimal(0))
    color: Mapped[str] = mapped_column(String(9), default="#3d6df2")
    include_in_total: Mapped[bool] = mapped_column(Boolean, default=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, server_default=func.now())


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60))
    type: Mapped[str] = mapped_column(String(10))  # expense|income
    color: Mapped[str] = mapped_column(String(9), default="#888888")
    icon: Mapped[str] = mapped_column(String(8), default="")
    exclude_from_analysis: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)


class Rule(Base):
    """Auto-categorization: when a transaction note contains `pattern`, it gets `category_id`."""

    __tablename__ = "rules"
    id: Mapped[int] = mapped_column(primary_key=True)
    pattern: Mapped[str] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(10))  # expense|income
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[str] = mapped_column(String(15), index=True)  # expense|income|transfer
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Money)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True, index=True)
    destination_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), nullable=True, index=True
    )
    destination_amount: Mapped[Decimal | None] = mapped_column(Money, nullable=True)
    note: Mapped[str] = mapped_column(String(300), default="")
    recurring_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurring.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, server_default=func.now())


class Budget(Base):
    """Monthly spending limit per category, expressed in the base currency."""

    __tablename__ = "budgets"
    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), unique=True)
    monthly_amount: Mapped[Decimal] = mapped_column(Money)


class Recurring(Base):
    """Recurring expense or income (rent, salary, internet...)."""

    __tablename__ = "recurring"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    type: Mapped[str] = mapped_column(String(10))  # expense|income
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"))
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    amount: Mapped[Decimal] = mapped_column(Money)
    frequency: Mapped[str] = mapped_column(String(12))  # weekly|biweekly|monthly|yearly
    next_date: Mapped[dt.date] = mapped_column(Date)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(String(300), default="")
