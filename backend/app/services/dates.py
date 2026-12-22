import calendar
from datetime import date, timedelta


def mes_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def parse_mes(key: str) -> date:
    y, m = key.split("-")
    return date(int(y), int(m), 1)


def sumar_meses(d: date, n: int) -> date:
    """Suma n meses conservando el día cuando es posible (31-ene + 1 = 28/29-feb)."""
    total = d.month - 1 + n
    y, m = d.year + total // 12, total % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def rango_mes(primero: date) -> tuple[date, date]:
    ultimo = calendar.monthrange(primero.year, primero.month)[1]
    return primero.replace(day=1), primero.replace(day=ultimo)


def dias_mes(d: date) -> int:
    return calendar.monthrange(d.year, d.month)[1]


def siguiente_fecha(d: date, frecuencia: str) -> date:
    if frecuencia == "semanal":
        return d + timedelta(days=7)
    if frecuencia == "quincenal":
        return d + timedelta(days=14)
    if frecuencia == "anual":
        return sumar_meses(d, 12)
    return sumar_meses(d, 1)


# Cuántas veces ocurre al mes, en promedio, cada frecuencia.
VECES_POR_MES = {"semanal": 52 / 12, "quincenal": 26 / 12, "mensual": 1, "anual": 1 / 12}
