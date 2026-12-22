"""Currency conversion using the exchange-rate history.

All rates are expressed relative to the base currency:
    rate(X, date) = how many units of X equal 1 unit of the base currency.

To convert a transaction, the rate in effect on its date is used (the latest
recorded on or before that date). So if the CUP is devalued, past expenses
keep the real value they had back then.
"""

from bisect import bisect_right
from collections import defaultdict
import datetime as dt
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Config, ExchangeRate

ONE = Decimal(1)


def base_currency(db: Session) -> str:
    cfg = db.get(Config, "base_currency")
    return cfg.value if cfg else "USD"


class Converter:
    def __init__(self, db: Session):
        self.base = base_currency(db)
        self._dates: dict[str, list[dt.date]] = defaultdict(list)
        self._rates: dict[str, list[Decimal]] = defaultdict(list)
        for t in db.scalars(select(ExchangeRate).order_by(ExchangeRate.currency_code, ExchangeRate.date)):
            self._dates[t.currency_code].append(t.date)
            self._rates[t.currency_code].append(t.rate)

    def rate(self, currency: str, date: dt.date | None = None) -> Decimal:
        if currency == self.base:
            return ONE
        dates = self._dates.get(currency)
        if not dates:
            return ONE  # no rate recorded: assume 1 so calculations don't break
        if date is None:
            return self._rates[currency][-1]
        i = bisect_right(dates, date)
        # Before the first known rate, the first one is used.
        return self._rates[currency][max(i - 1, 0)]

    def to_base(self, amount: Decimal, currency: str, date: dt.date | None = None) -> Decimal:
        return amount / self.rate(currency, date)

    def convert(self, amount: Decimal, from_currency: str, to_currency: str, date: dt.date | None = None) -> Decimal:
        return self.to_base(amount, from_currency, date) * self.rate(to_currency, date)

    def dates_of(self, currency: str) -> list[dt.date]:
        return list(self._dates.get(currency, []))
