"""Respaldo (exportar/importar JSON) y exportación CSV."""

import csv
import io
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Categoria, Config, Cuenta, Moneda, Movimiento, Presupuesto, Recurrente, TasaCambio
from ..services.converter import Conversor
from ..services.finance import monedas_por_cuenta, valor_base

router = APIRouter(prefix="/datos", tags=["datos"])

# Orden de inserción respetando claves foráneas.
TABLAS = [Config, Moneda, TasaCambio, Cuenta, Categoria, Recurrente, Movimiento, Presupuesto]


def _fila(obj) -> dict:
    out = {}
    for col in obj.__table__.columns:
        v = getattr(obj, col.key)
        if isinstance(v, (date, datetime)):
            v = v.isoformat()
        elif v is not None and not isinstance(v, (bool, int, str)):
            v = str(v)  # Decimal -> texto exacto
        out[col.key] = v
    return out


@router.get("/exportar")
def exportar(db: Session = Depends(get_db)):
    data = {"version": 1, "exportado_en": datetime.now().isoformat()}
    for t in TABLAS:
        data[t.__tablename__] = [_fila(o) for o in db.scalars(select(t))]
    return data


@router.post("/importar")
def importar(data: dict, db: Session = Depends(get_db)):
    """Reemplaza TODOS los datos por los del respaldo."""
    if data.get("version") != 1 or "movimientos" not in data:
        raise HTTPException(422, "El archivo no es un respaldo válido")
    try:
        for t in reversed(TABLAS):
            db.execute(delete(t))
        for t in TABLAS:
            cols = t.__table__.columns
            for fila in data.get(t.__tablename__, []):
                vals = {}
                for col in cols:
                    if col.key not in fila:
                        continue
                    v = fila[col.key]
                    if v is not None and col.key in ("fecha", "proxima_fecha"):
                        v = date.fromisoformat(v)
                    elif v is not None and col.key in ("creado_en", "creada_en"):
                        v = datetime.fromisoformat(v)
                    vals[col.key] = v
                db.add(t(**vals))
            db.flush()
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(422, f"No se pudo importar: {e}") from e
    return {"ok": True, "movimientos": len(data["movimientos"])}


@router.get("/movimientos.csv")
def exportar_csv(db: Session = Depends(get_db)):
    conv, monedas = Conversor(db), monedas_por_cuenta(db)
    cuentas = {c.id: c for c in db.scalars(select(Cuenta))}
    cats = {c.id: c.nombre for c in db.scalars(select(Categoria))}
    buf = io.StringIO()
    buf.write("﻿")  # BOM para que Excel lea bien los acentos
    w = csv.writer(buf)
    w.writerow(
        ["fecha", "tipo", "cuenta", "moneda", "monto", "categoria", "cuenta_destino", "monto_destino",
         f"valor_{conv.base}", "nota"]
    )
    for m in db.scalars(select(Movimiento).order_by(Movimiento.fecha, Movimiento.id)):
        c, d = cuentas.get(m.cuenta_id), cuentas.get(m.cuenta_destino_id)
        w.writerow([
            m.fecha.isoformat(), m.tipo, c.nombre if c else "", c.moneda_codigo if c else "", m.monto,
            cats.get(m.categoria_id, ""), d.nombre if d else "", m.monto_destino or "",
            "" if m.tipo == "transferencia" else round(valor_base(m, conv, monedas), 2), m.nota,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="movimientos-{date.today()}.csv"'},
    )


@router.delete("/todo", status_code=204)
def borrar_todo(db: Session = Depends(get_db)):
    """Borra todos los datos y vuelve a la configuración inicial."""
    from ..seed import sembrar

    for t in reversed(TABLAS):
        db.execute(delete(t))
    db.commit()
    sembrar(db)
