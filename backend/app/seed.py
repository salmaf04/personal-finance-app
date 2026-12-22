"""Datos iniciales: monedas y categorías por defecto (todo editable después)."""

from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Categoria, Config, Moneda, TasaCambio

MONEDAS = [
    # codigo, nombre, simbolo, tasa respecto a USD (aproximada: ajústala en la app)
    ("USD", "Dólar estadounidense", "$", None),
    ("EUR", "Euro", "€", "0.92"),
    ("CUP", "Peso cubano", "₱", "400"),
]

CATEGORIAS = [
    ("Comida", "gasto", "#f2994a", "🍽️"),
    ("Transporte", "gasto", "#2d9cdb", "🚌"),
    ("Casa y servicios", "gasto", "#9b51e0", "🏠"),
    ("Salud", "gasto", "#eb5757", "💊"),
    ("Ropa", "gasto", "#e2b93b", "👕"),
    ("Ocio", "gasto", "#27ae60", "🎉"),
    ("Comunicaciones", "gasto", "#56ccf2", "📱"),
    ("Educación", "gasto", "#6d5dfc", "📚"),
    ("Regalos", "gasto", "#ff7eb6", "🎁"),
    ("Otros gastos", "gasto", "#828282", "📦"),
    ("Salario", "ingreso", "#219653", "💼"),
    ("Remesa", "ingreso", "#6fcf97", "✉️"),
    ("Ventas y extras", "ingreso", "#bb6bd9", "🛒"),
    ("Otros ingresos", "ingreso", "#4f4f4f", "➕"),
]


def sembrar(db: Session) -> None:
    if db.scalar(select(Moneda.codigo).limit(1)):
        return
    db.add(Config(clave="moneda_base", valor="USD"))
    hoy = date.today()
    for codigo, nombre, simbolo, tasa in MONEDAS:
        m = Moneda(codigo=codigo, nombre=nombre, simbolo=simbolo)
        if tasa:
            m.tasas.append(TasaCambio(fecha=hoy, tasa=Decimal(tasa)))
        db.add(m)
    for nombre, tipo, color, icono in CATEGORIAS:
        db.add(Categoria(nombre=nombre, tipo=tipo, color=color, icono=icono))
    db.commit()
