"""Presupuestos por categoría y movimientos recurrentes."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Categoria, Cuenta, Movimiento, Presupuesto, Recurrente
from ..schemas import (
    MovimientoOut,
    PresupuestoEstado,
    PresupuestoIn,
    PresupuestoOut,
    RecurrenteIn,
    RecurrenteOut,
    RegistrarRecurrenteIn,
)
from ..services.dates import parse_mes, siguiente_fecha
from ..services.finance import Analizador

router = APIRouter(tags=["planificacion"])


# ---------------------------------------------------------------- presupuestos
@router.get("/presupuestos", response_model=list[PresupuestoOut])
def listar_presupuestos(db: Session = Depends(get_db)):
    return db.scalars(select(Presupuesto)).all()


@router.get("/presupuestos/estado", response_model=list[PresupuestoEstado])
def estado_presupuestos(mes: str | None = None, db: Session = Depends(get_db)):
    a = Analizador(db)
    primero = parse_mes(mes) if mes else a.hoy.replace(day=1)
    return a.presupuestos_estado(primero)


@router.put("/presupuestos", response_model=PresupuestoOut)
def guardar_presupuesto(data: PresupuestoIn, db: Session = Depends(get_db)):
    """Crea o actualiza el presupuesto de una categoría de gasto."""
    cat = db.get(Categoria, data.categoria_id)
    if not cat or cat.tipo != "gasto":
        raise HTTPException(422, "Elige una categoría de gasto")
    p = db.scalar(select(Presupuesto).where(Presupuesto.categoria_id == data.categoria_id))
    if p:
        p.monto_mensual = data.monto_mensual
    else:
        p = Presupuesto(**data.model_dump())
        db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/presupuestos/{pid}", status_code=204)
def borrar_presupuesto(pid: int, db: Session = Depends(get_db)):
    p = db.get(Presupuesto, pid)
    if not p:
        raise HTTPException(404, "Presupuesto no encontrado")
    db.delete(p)
    db.commit()


# ---------------------------------------------------------------- recurrentes
def _rec_out(r: Recurrente, a: Analizador) -> RecurrenteOut:
    o = RecurrenteOut.model_validate(r)
    o.monto_mensual_base = a.recurrente_mensual_base(r)
    return o


def _validar_rec(db: Session, data: RecurrenteIn) -> None:
    if not db.get(Cuenta, data.cuenta_id):
        raise HTTPException(422, "Cuenta no encontrada")
    cat = db.get(Categoria, data.categoria_id)
    if not cat or cat.tipo != data.tipo:
        raise HTTPException(422, "La categoría no coincide con el tipo")


def _get_rec(db: Session, rid: int) -> Recurrente:
    r = db.get(Recurrente, rid)
    if not r:
        raise HTTPException(404, "Recurrente no encontrado")
    return r


@router.get("/recurrentes", response_model=list[RecurrenteOut])
def listar_recurrentes(db: Session = Depends(get_db)):
    a = Analizador(db)
    rs = db.scalars(select(Recurrente).order_by(Recurrente.activo.desc(), Recurrente.proxima_fecha)).all()
    return [_rec_out(r, a) for r in rs]


@router.get("/recurrentes/pendientes", response_model=list[RecurrenteOut])
def pendientes(db: Session = Depends(get_db)):
    """Recurrentes activos cuya próxima fecha ya llegó y aún no se han registrado."""
    a = Analizador(db)
    rs = db.scalars(
        select(Recurrente)
        .where(Recurrente.activo.is_(True), Recurrente.proxima_fecha <= date.today())
        .order_by(Recurrente.proxima_fecha)
    ).all()
    return [_rec_out(r, a) for r in rs]


@router.post("/recurrentes", response_model=RecurrenteOut, status_code=201)
def crear_recurrente(data: RecurrenteIn, db: Session = Depends(get_db)):
    _validar_rec(db, data)
    r = Recurrente(**data.model_dump())
    db.add(r)
    db.commit()
    db.refresh(r)
    return _rec_out(r, Analizador(db))


@router.put("/recurrentes/{rid}", response_model=RecurrenteOut)
def editar_recurrente(rid: int, data: RecurrenteIn, db: Session = Depends(get_db)):
    r = _get_rec(db, rid)
    _validar_rec(db, data)
    for k, v in data.model_dump().items():
        setattr(r, k, v)
    db.commit()
    return _rec_out(r, Analizador(db))


@router.delete("/recurrentes/{rid}", status_code=204)
def borrar_recurrente(rid: int, db: Session = Depends(get_db)):
    db.delete(_get_rec(db, rid))
    db.commit()


@router.post("/recurrentes/{rid}/registrar", response_model=MovimientoOut)
def registrar(rid: int, data: RegistrarRecurrenteIn, db: Session = Depends(get_db)):
    """Registra la ocurrencia pendiente como movimiento real y avanza la próxima fecha."""
    r = _get_rec(db, rid)
    m = Movimiento(
        tipo=r.tipo,
        fecha=data.fecha or r.proxima_fecha,
        cuenta_id=r.cuenta_id,
        categoria_id=r.categoria_id,
        monto=data.monto or r.monto,
        nota=r.nombre,
        recurrente_id=r.id,
    )
    db.add(m)
    r.proxima_fecha = siguiente_fecha(r.proxima_fecha, r.frecuencia)
    db.commit()
    db.refresh(m)
    return MovimientoOut.model_validate(m)


@router.post("/recurrentes/{rid}/saltar", response_model=RecurrenteOut)
def saltar(rid: int, db: Session = Depends(get_db)):
    """Omite la ocurrencia pendiente (no se pagó/cobró esta vez)."""
    r = _get_rec(db, rid)
    r.proxima_fecha = siguiente_fecha(r.proxima_fecha, r.frecuencia)
    db.commit()
    return _rec_out(r, Analizador(db))
