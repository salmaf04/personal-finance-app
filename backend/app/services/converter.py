"""Conversión entre monedas usando el historial de tasas.

Todas las tasas se expresan respecto a la moneda principal:
    tasa(X, fecha) = cuántas unidades de X vale 1 unidad de la moneda principal.

Para convertir un movimiento se usa la tasa vigente en su fecha (la última
registrada en o antes de esa fecha). Así, si el CUP se devalúa, los gastos
del pasado conservan su valor real de entonces.
"""

from bisect import bisect_right
from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Config, TasaCambio

UNO = Decimal(1)


def moneda_base(db: Session) -> str:
    cfg = db.get(Config, "moneda_base")
    return cfg.valor if cfg else "USD"


class Conversor:
    def __init__(self, db: Session):
        self.base = moneda_base(db)
        self._fechas: dict[str, list[date]] = defaultdict(list)
        self._tasas: dict[str, list[Decimal]] = defaultdict(list)
        for t in db.scalars(select(TasaCambio).order_by(TasaCambio.moneda_codigo, TasaCambio.fecha)):
            self._fechas[t.moneda_codigo].append(t.fecha)
            self._tasas[t.moneda_codigo].append(t.tasa)

    def tasa(self, moneda: str, fecha: date | None = None) -> Decimal:
        if moneda == self.base:
            return UNO
        fechas = self._fechas.get(moneda)
        if not fechas:
            return UNO  # sin tasa registrada: se asume 1 para no romper los cálculos
        if fecha is None:
            return self._tasas[moneda][-1]
        i = bisect_right(fechas, fecha)
        # Antes de la primera tasa conocida se usa la primera.
        return self._tasas[moneda][max(i - 1, 0)]

    def a_base(self, monto: Decimal, moneda: str, fecha: date | None = None) -> Decimal:
        return monto / self.tasa(moneda, fecha)

    def convertir(self, monto: Decimal, de: str, a: str, fecha: date | None = None) -> Decimal:
        return self.a_base(monto, de, fecha) * self.tasa(a, fecha)

    def fechas_de(self, moneda: str) -> list[date]:
        return list(self._fechas.get(moneda, []))
