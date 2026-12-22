from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Categoria, Cuenta, Moneda, Movimiento
from ..schemas import AjusteSaldoIn, CuentaIn, CuentaOut, MovimientoOut
from ..services.converter import Conversor
from ..services.finance import saldos

router = APIRouter(prefix="/cuentas", tags=["cuentas"])


def _out(c: Cuenta, sal: dict[int, Decimal], conv: Conversor, n: int) -> CuentaOut:
    s = sal.get(c.id, c.saldo_inicial)
    out = CuentaOut.model_validate(c)
    out.saldo = s
    out.saldo_base = conv.a_base(s, c.moneda_codigo)
    out.num_movimientos = n
    return out


def _conteos(db: Session) -> dict[int, int]:
    res: dict[int, int] = {}
    for col in (Movimiento.cuenta_id, Movimiento.cuenta_destino_id):
        for cid, n in db.execute(select(col, func.count()).where(col.is_not(None)).group_by(col)):
            res[cid] = res.get(cid, 0) + n
    return res


def _get(db: Session, cuenta_id: int) -> Cuenta:
    c = db.get(Cuenta, cuenta_id)
    if not c:
        raise HTTPException(404, "Cuenta no encontrada")
    return c


@router.get("", response_model=list[CuentaOut])
def listar(incluir_archivadas: bool = True, db: Session = Depends(get_db)):
    q = select(Cuenta).order_by(Cuenta.archivada, Cuenta.orden, Cuenta.id)
    if not incluir_archivadas:
        q = q.where(Cuenta.archivada.is_(False))
    sal, conv, cnt = saldos(db), Conversor(db), _conteos(db)
    return [_out(c, sal, conv, cnt.get(c.id, 0)) for c in db.scalars(q)]


@router.post("", response_model=CuentaOut, status_code=201)
def crear(data: CuentaIn, db: Session = Depends(get_db)):
    if not db.get(Moneda, data.moneda_codigo):
        raise HTTPException(422, "Moneda desconocida")
    c = Cuenta(**data.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return _out(c, saldos(db), Conversor(db), 0)


@router.put("/{cuenta_id}", response_model=CuentaOut)
def editar(cuenta_id: int, data: CuentaIn, db: Session = Depends(get_db)):
    c = _get(db, cuenta_id)
    if data.moneda_codigo != c.moneda_codigo:
        if _conteos(db).get(c.id):
            raise HTTPException(409, "No se puede cambiar la moneda de una cuenta con movimientos")
        if not db.get(Moneda, data.moneda_codigo):
            raise HTTPException(422, "Moneda desconocida")
    for k, v in data.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return _out(c, saldos(db), Conversor(db), _conteos(db).get(c.id, 0))


@router.delete("/{cuenta_id}", status_code=204)
def borrar(cuenta_id: int, db: Session = Depends(get_db)):
    """Borra la cuenta y todos sus movimientos (incluidas transferencias)."""
    c = _get(db, cuenta_id)
    for m in db.scalars(
        select(Movimiento).where(or_(Movimiento.cuenta_id == c.id, Movimiento.cuenta_destino_id == c.id))
    ):
        db.delete(m)
    db.delete(c)
    db.commit()


@router.post("/{cuenta_id}/ajustar", response_model=MovimientoOut | None)
def ajustar_saldo(cuenta_id: int, data: AjusteSaldoIn, db: Session = Depends(get_db)):
    """Crea un movimiento de ajuste para que el saldo coincida con el real."""
    c = _get(db, cuenta_id)
    actual = saldos(db).get(c.id, c.saldo_inicial)
    diff = (data.saldo_real - actual).quantize(Decimal("0.0001"))
    if diff == 0:
        return None
    tipo = "ingreso" if diff > 0 else "gasto"
    cat = db.scalar(select(Categoria).where(Categoria.nombre == "Ajuste de saldo", Categoria.tipo == tipo))
    if not cat:
        cat = Categoria(nombre="Ajuste de saldo", tipo=tipo, color="#9e9e9e", icono="⚖️", excluir_de_analisis=True)
        db.add(cat)
        db.flush()
    m = Movimiento(
        tipo=tipo,
        fecha=data.fecha or date.today(),
        cuenta_id=c.id,
        monto=abs(diff),
        categoria_id=cat.id,
        nota="Ajuste de saldo",
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return MovimientoOut.model_validate(m)
