from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, model_validator

# Decimal exacto internamente, número en el JSON (más cómodo en el frontend).
Monto = Annotated[Decimal, PlainSerializer(lambda v: float(v), return_type=float, when_used="json")]
MontoPositivo = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]

TipoCuenta = Literal["efectivo", "banco", "tarjeta", "ahorro", "inversion", "otro"]
TipoCategoria = Literal["gasto", "ingreso"]
TipoMovimiento = Literal["gasto", "ingreso", "transferencia"]
Frecuencia = Literal["semanal", "quincenal", "mensual", "anual"]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Config ----------
class ConfigOut(BaseModel):
    moneda_base: str


class ConfigIn(BaseModel):
    moneda_base: str


# ---------- Monedas ----------
class MonedaIn(BaseModel):
    codigo: Annotated[str, Field(min_length=2, max_length=10)]
    nombre: str = ""
    simbolo: str = ""
    tasa: Annotated[Decimal, Field(gt=0)] | None = None


class MonedaUpdate(BaseModel):
    nombre: str | None = None
    simbolo: str | None = None


class MonedaOut(BaseModel):
    codigo: str
    nombre: str
    simbolo: str
    es_base: bool
    tasa_actual: Monto
    fecha_tasa: date | None


class TasaIn(BaseModel):
    fecha: date
    tasa: Annotated[Decimal, Field(gt=0)]


class TasaOut(ORM):
    id: int
    moneda_codigo: str
    fecha: date
    tasa: Monto


# ---------- Cuentas ----------
class CuentaIn(BaseModel):
    nombre: Annotated[str, Field(min_length=1, max_length=80)]
    tipo: TipoCuenta = "efectivo"
    moneda_codigo: str
    saldo_inicial: Decimal = Decimal(0)
    color: Color = "#3d6df2"
    incluir_en_total: bool = True
    archivada: bool = False
    orden: int = 0


class CuentaOut(ORM):
    id: int
    nombre: str
    tipo: str
    moneda_codigo: str
    saldo_inicial: Monto
    color: str
    incluir_en_total: bool
    archivada: bool
    orden: int
    saldo: Monto = Decimal(0)
    saldo_base: Monto = Decimal(0)
    num_movimientos: int = 0


class AjusteSaldoIn(BaseModel):
    saldo_real: Decimal
    fecha: date | None = None


# ---------- Categorías ----------
class CategoriaIn(BaseModel):
    nombre: Annotated[str, Field(min_length=1, max_length=60)]
    tipo: TipoCategoria
    color: Color = "#888888"
    icono: str = ""
    excluir_de_analisis: bool = False
    archivada: bool = False


class CategoriaOut(ORM):
    id: int
    nombre: str
    tipo: str
    color: str
    icono: str
    excluir_de_analisis: bool
    archivada: bool


# ---------- Movimientos ----------
class MovimientoIn(BaseModel):
    tipo: TipoMovimiento
    fecha: date
    cuenta_id: int
    monto: MontoPositivo
    categoria_id: int | None = None
    cuenta_destino_id: int | None = None
    monto_destino: MontoPositivo | None = None
    nota: Annotated[str, Field(max_length=300)] = ""

    @model_validator(mode="after")
    def _validar(self):
        if self.tipo == "transferencia":
            if self.cuenta_destino_id is None:
                raise ValueError("La transferencia necesita una cuenta destino")
            if self.cuenta_destino_id == self.cuenta_id:
                raise ValueError("La cuenta origen y destino deben ser distintas")
            self.categoria_id = None
        else:
            if self.categoria_id is None:
                raise ValueError("Los gastos e ingresos necesitan una categoría")
            self.cuenta_destino_id = None
            self.monto_destino = None
        return self


class MovimientoOut(ORM):
    id: int
    tipo: str
    fecha: date
    cuenta_id: int
    monto: Monto
    categoria_id: int | None
    cuenta_destino_id: int | None
    monto_destino: Monto | None
    nota: str
    recurrente_id: int | None
    valor_base: Monto = Decimal(0)


class MovimientosPage(BaseModel):
    items: list[MovimientoOut]
    total: int
    total_ingresos_base: Monto
    total_gastos_base: Monto


# ---------- Presupuestos ----------
class PresupuestoIn(BaseModel):
    categoria_id: int
    monto_mensual: MontoPositivo


class PresupuestoOut(ORM):
    id: int
    categoria_id: int
    monto_mensual: Monto


class PresupuestoEstado(BaseModel):
    id: int
    categoria_id: int
    categoria: str
    color: str
    limite: Monto
    gastado: Monto
    proyectado: Monto
    porcentaje: float
    estado: Literal["ok", "cerca", "excedido", "en_camino_a_exceder"]


# ---------- Recurrentes ----------
class RecurrenteIn(BaseModel):
    nombre: Annotated[str, Field(min_length=1, max_length=80)]
    tipo: TipoCategoria
    cuenta_id: int
    categoria_id: int
    monto: MontoPositivo
    frecuencia: Frecuencia = "mensual"
    proxima_fecha: date
    activo: bool = True
    nota: str = ""


class RecurrenteOut(ORM):
    id: int
    nombre: str
    tipo: str
    cuenta_id: int
    categoria_id: int
    monto: Monto
    frecuencia: str
    proxima_fecha: date
    activo: bool
    nota: str
    monto_mensual_base: Monto = Decimal(0)


class RegistrarRecurrenteIn(BaseModel):
    monto: MontoPositivo | None = None
    fecha: date | None = None
