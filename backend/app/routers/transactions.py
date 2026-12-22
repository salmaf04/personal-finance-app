from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Categoria, Cuenta, Movimiento
from ..schemas import MovimientoIn, MovimientoOut, MovimientosPage
from ..services.converter import Conversor
from ..services.finance import monedas_por_cuenta, valor_base

router = APIRouter(prefix="/movimientos", tags=["movimientos"])


def _validar(db: Session, data: MovimientoIn) -> None:
    origen = db.get(Cuenta, data.cuenta_id)
    if not origen:
        raise HTTPException(422, "Cuenta no encontrada")
    if data.tipo == "transferencia":
        destino = db.get(Cuenta, data.cuenta_destino_id)
        if not destino:
            raise HTTPException(422, "Cuenta destino no encontrada")
        if data.monto_destino is None:
            if destino.moneda_codigo != origen.moneda_codigo:
                conv = Conversor(db)
                data.monto_destino = conv.convertir(
                    data.monto, origen.moneda_codigo, destino.moneda_codigo, data.fecha
                ).quantize(Decimal("0.01"))
            else:
                data.monto_destino = data.monto
    else:
        cat = db.get(Categoria, data.categoria_id)
        if not cat:
            raise HTTPException(422, "Categoría no encontrada")
        if cat.tipo != data.tipo:
            raise HTTPException(422, f"La categoría «{cat.nombre}» es de tipo {cat.tipo}")


def _out(m: Movimiento, conv: Conversor, monedas: dict[int, str]) -> MovimientoOut:
    o = MovimientoOut.model_validate(m)
    o.valor_base = valor_base(m, conv, monedas)
    return o


@router.get("", response_model=MovimientosPage)
def listar(
    desde: date | None = None,
    hasta: date | None = None,
    cuenta_id: int | None = None,
    categoria_id: int | None = None,
    tipo: str | None = None,
    q: str | None = None,
    limit: int = Query(100, le=1000),
    offset: int = 0,
    db: Session = Depends(get_db),
):
    filtros = []
    if desde:
        filtros.append(Movimiento.fecha >= desde)
    if hasta:
        filtros.append(Movimiento.fecha <= hasta)
    if cuenta_id:
        filtros.append(or_(Movimiento.cuenta_id == cuenta_id, Movimiento.cuenta_destino_id == cuenta_id))
    if categoria_id:
        filtros.append(Movimiento.categoria_id == categoria_id)
    if tipo:
        filtros.append(Movimiento.tipo == tipo)
    if q:
        filtros.append(Movimiento.nota.ilike(f"%{q}%"))

    conv, monedas = Conversor(db), monedas_por_cuenta(db)
    todos = db.scalars(select(Movimiento).where(*filtros)).all()
    ing = sum((valor_base(m, conv, monedas) for m in todos if m.tipo == "ingreso"), Decimal(0))
    gas = sum((valor_base(m, conv, monedas) for m in todos if m.tipo == "gasto"), Decimal(0))

    items = db.scalars(
        select(Movimiento)
        .where(*filtros)
        .order_by(Movimiento.fecha.desc(), Movimiento.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    total = db.scalar(select(func.count()).select_from(Movimiento).where(*filtros))
    return MovimientosPage(
        items=[_out(m, conv, monedas) for m in items], total=total, total_ingresos_base=ing, total_gastos_base=gas
    )


@router.post("", response_model=MovimientoOut, status_code=201)
def crear(data: MovimientoIn, db: Session = Depends(get_db)):
    _validar(db, data)
    m = Movimiento(**data.model_dump())
    db.add(m)
    db.commit()
    db.refresh(m)
    return _out(m, Conversor(db), monedas_por_cuenta(db))


@router.put("/{mov_id}", response_model=MovimientoOut)
def editar(mov_id: int, data: MovimientoIn, db: Session = Depends(get_db)):
    m = db.get(Movimiento, mov_id)
    if not m:
        raise HTTPException(404, "Movimiento no encontrado")
    _validar(db, data)
    for k, v in data.model_dump().items():
        setattr(m, k, v)
    db.commit()
    return _out(m, Conversor(db), monedas_por_cuenta(db))


@router.delete("/{mov_id}", status_code=204)
def borrar(mov_id: int, db: Session = Depends(get_db)):
    m = db.get(Movimiento, mov_id)
    if not m:
        raise HTTPException(404, "Movimiento no encontrado")
    db.delete(m)
    db.commit()
