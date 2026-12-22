from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, ExactDecimal, Money


class Config(Base):
    """Configuración clave/valor (p. ej. la moneda principal)."""

    __tablename__ = "config"
    clave: Mapped[str] = mapped_column(String(50), primary_key=True)
    valor: Mapped[str] = mapped_column(String(200))


class Moneda(Base):
    __tablename__ = "monedas"
    codigo: Mapped[str] = mapped_column(String(10), primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60), default="")
    simbolo: Mapped[str] = mapped_column(String(8), default="")

    tasas: Mapped[list["TasaCambio"]] = relationship(
        back_populates="moneda", cascade="all, delete-orphan", order_by="TasaCambio.fecha"
    )


class TasaCambio(Base):
    """Historial de tasas: `tasa` = unidades de la moneda por 1 unidad de la moneda principal."""

    __tablename__ = "tasas_cambio"
    __table_args__ = (UniqueConstraint("moneda_codigo", "fecha"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    moneda_codigo: Mapped[str] = mapped_column(ForeignKey("monedas.codigo", ondelete="CASCADE"), index=True)
    fecha: Mapped[date] = mapped_column(Date, index=True)
    tasa: Mapped[Decimal] = mapped_column(ExactDecimal)

    moneda: Mapped[Moneda] = relationship(back_populates="tasas")


class Cuenta(Base):
    __tablename__ = "cuentas"
    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(80))
    tipo: Mapped[str] = mapped_column(String(20), default="efectivo")  # efectivo|banco|tarjeta|ahorro|inversion|otro
    moneda_codigo: Mapped[str] = mapped_column(ForeignKey("monedas.codigo"))
    saldo_inicial: Mapped[Decimal] = mapped_column(Money, default=Decimal(0))
    color: Mapped[str] = mapped_column(String(9), default="#3d6df2")
    incluir_en_total: Mapped[bool] = mapped_column(Boolean, default=True)
    archivada: Mapped[bool] = mapped_column(Boolean, default=False)
    orden: Mapped[int] = mapped_column(Integer, default=0)
    creada_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Categoria(Base):
    __tablename__ = "categorias"
    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60))
    tipo: Mapped[str] = mapped_column(String(10))  # gasto|ingreso
    color: Mapped[str] = mapped_column(String(9), default="#888888")
    icono: Mapped[str] = mapped_column(String(8), default="")
    excluir_de_analisis: Mapped[bool] = mapped_column(Boolean, default=False)
    archivada: Mapped[bool] = mapped_column(Boolean, default=False)


class Movimiento(Base):
    __tablename__ = "movimientos"
    id: Mapped[int] = mapped_column(primary_key=True)
    tipo: Mapped[str] = mapped_column(String(15), index=True)  # gasto|ingreso|transferencia
    fecha: Mapped[date] = mapped_column(Date, index=True)
    cuenta_id: Mapped[int] = mapped_column(ForeignKey("cuentas.id", ondelete="CASCADE"), index=True)
    monto: Mapped[Decimal] = mapped_column(Money)
    categoria_id: Mapped[int | None] = mapped_column(ForeignKey("categorias.id"), nullable=True, index=True)
    cuenta_destino_id: Mapped[int | None] = mapped_column(
        ForeignKey("cuentas.id", ondelete="CASCADE"), nullable=True, index=True
    )
    monto_destino: Mapped[Decimal | None] = mapped_column(Money, nullable=True)
    nota: Mapped[str] = mapped_column(String(300), default="")
    recurrente_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurrentes.id", ondelete="SET NULL"), nullable=True
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Presupuesto(Base):
    """Límite mensual de gasto por categoría, expresado en la moneda principal."""

    __tablename__ = "presupuestos"
    id: Mapped[int] = mapped_column(primary_key=True)
    categoria_id: Mapped[int] = mapped_column(ForeignKey("categorias.id", ondelete="CASCADE"), unique=True)
    monto_mensual: Mapped[Decimal] = mapped_column(Money)


class Recurrente(Base):
    """Gasto o ingreso que se repite (alquiler, salario, internet...)."""

    __tablename__ = "recurrentes"
    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(80))
    tipo: Mapped[str] = mapped_column(String(10))  # gasto|ingreso
    cuenta_id: Mapped[int] = mapped_column(ForeignKey("cuentas.id", ondelete="CASCADE"))
    categoria_id: Mapped[int] = mapped_column(ForeignKey("categorias.id"))
    monto: Mapped[Decimal] = mapped_column(Money)
    frecuencia: Mapped[str] = mapped_column(String(12))  # semanal|quincenal|mensual|anual
    proxima_fecha: Mapped[date] = mapped_column(Date)
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    nota: Mapped[str] = mapped_column(String(300), default="")
