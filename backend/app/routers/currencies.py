from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Config, Cuenta, Moneda, TasaCambio
from ..schemas import ConfigIn, ConfigOut, MonedaIn, MonedaOut, MonedaUpdate, TasaIn, TasaOut
from ..services.converter import Conversor, moneda_base

router = APIRouter(tags=["monedas"])


def _moneda_out(m: Moneda, base: str) -> MonedaOut:
    ultima = m.tasas[-1] if m.tasas else None
    return MonedaOut(
        codigo=m.codigo,
        nombre=m.nombre,
        simbolo=m.simbolo,
        es_base=m.codigo == base,
        tasa_actual=Decimal(1) if m.codigo == base else (ultima.tasa if ultima else Decimal(1)),
        fecha_tasa=ultima.fecha if ultima else None,
    )


def _get(db: Session, codigo: str) -> Moneda:
    m = db.get(Moneda, codigo.upper())
    if not m:
        raise HTTPException(404, "Moneda no encontrada")
    return m


@router.get("/config", response_model=ConfigOut)
def get_config(db: Session = Depends(get_db)):
    return ConfigOut(moneda_base=moneda_base(db))


@router.put("/config", response_model=ConfigOut)
def set_config(data: ConfigIn, db: Session = Depends(get_db)):
    nueva = _get(db, data.moneda_base).codigo
    vieja = moneda_base(db)
    if nueva != vieja:
        cambiar_moneda_base(db, vieja, nueva)
    db.commit()
    return ConfigOut(moneda_base=nueva)


def cambiar_moneda_base(db: Session, vieja: str, nueva: str) -> None:
    """Re-expresa todo el historial de tasas respecto a la nueva moneda principal.

    Para cada fecha en la que hay alguna tasa registrada:
        tasa_nueva(X, f) = tasa_vieja(X, f) / tasa_vieja(nueva, f)
    """
    conv = Conversor(db)
    fechas_nueva = conv.fechas_de(nueva) or [date.today()]
    filas: list[TasaCambio] = []
    for m in db.scalars(select(Moneda)):
        if m.codigo == nueva:
            continue
        fechas = sorted(set(conv.fechas_de(m.codigo)) | set(fechas_nueva))
        for f in fechas:
            filas.append(
                TasaCambio(moneda_codigo=m.codigo, fecha=f, tasa=conv.tasa(m.codigo, f) / conv.tasa(nueva, f))
            )
    db.execute(delete(TasaCambio))
    db.add_all(filas)
    cfg = db.get(Config, "moneda_base") or Config(clave="moneda_base")
    cfg.valor = nueva
    db.add(cfg)


@router.get("/monedas", response_model=list[MonedaOut])
def listar(db: Session = Depends(get_db)):
    base = moneda_base(db)
    monedas = db.scalars(select(Moneda).order_by(Moneda.codigo)).all()
    return sorted((_moneda_out(m, base) for m in monedas), key=lambda x: (not x.es_base, x.codigo))


@router.post("/monedas", response_model=MonedaOut, status_code=201)
def crear(data: MonedaIn, db: Session = Depends(get_db)):
    codigo = data.codigo.strip().upper()
    if db.get(Moneda, codigo):
        raise HTTPException(409, "Esa moneda ya existe")
    base = moneda_base(db)
    if codigo != base and data.tasa is None:
        raise HTTPException(422, "Indica la tasa de cambio respecto a la moneda principal")
    m = Moneda(codigo=codigo, nombre=data.nombre, simbolo=data.simbolo)
    db.add(m)
    if codigo != base:
        m.tasas.append(TasaCambio(fecha=date.today(), tasa=data.tasa))
    db.commit()
    db.refresh(m)
    return _moneda_out(m, base)


@router.patch("/monedas/{codigo}", response_model=MonedaOut)
def editar(codigo: str, data: MonedaUpdate, db: Session = Depends(get_db)):
    m = _get(db, codigo)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    db.commit()
    return _moneda_out(m, moneda_base(db))


@router.delete("/monedas/{codigo}", status_code=204)
def borrar(codigo: str, db: Session = Depends(get_db)):
    m = _get(db, codigo)
    if m.codigo == moneda_base(db):
        raise HTTPException(409, "No puedes borrar la moneda principal")
    if db.scalar(select(Cuenta.id).where(Cuenta.moneda_codigo == m.codigo).limit(1)):
        raise HTTPException(409, "Hay cuentas que usan esta moneda")
    db.delete(m)
    db.commit()


@router.get("/monedas/{codigo}/tasas", response_model=list[TasaOut])
def tasas(codigo: str, db: Session = Depends(get_db)):
    m = _get(db, codigo)
    return list(reversed(m.tasas))


@router.post("/monedas/{codigo}/tasas", response_model=TasaOut, status_code=201)
def agregar_tasa(codigo: str, data: TasaIn, db: Session = Depends(get_db)):
    """Registra la tasa de una fecha. Si ya había una ese día, la reemplaza."""
    m = _get(db, codigo)
    if m.codigo == moneda_base(db):
        raise HTTPException(409, "La moneda principal siempre vale 1")
    t = db.scalar(select(TasaCambio).where(TasaCambio.moneda_codigo == m.codigo, TasaCambio.fecha == data.fecha))
    if t:
        t.tasa = data.tasa
    else:
        t = TasaCambio(moneda_codigo=m.codigo, fecha=data.fecha, tasa=data.tasa)
        db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/tasas/{tasa_id}", status_code=204)
def borrar_tasa(tasa_id: int, db: Session = Depends(get_db)):
    t = db.get(TasaCambio, tasa_id)
    if not t:
        raise HTTPException(404, "Tasa no encontrada")
    n = len(db.scalars(select(TasaCambio.id).where(TasaCambio.moneda_codigo == t.moneda_codigo)).all())
    if n <= 1:
        raise HTTPException(409, "La moneda debe tener al menos una tasa")
    db.delete(t)
    db.commit()
