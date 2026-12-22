from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Categoria, Movimiento, Recurrente
from ..schemas import CategoriaIn, CategoriaOut

router = APIRouter(prefix="/categorias", tags=["categorias"])


@router.get("", response_model=list[CategoriaOut])
def listar(db: Session = Depends(get_db)):
    return db.scalars(select(Categoria).order_by(Categoria.tipo, Categoria.archivada, Categoria.nombre)).all()


@router.post("", response_model=CategoriaOut, status_code=201)
def crear(data: CategoriaIn, db: Session = Depends(get_db)):
    c = Categoria(**data.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.put("/{cat_id}", response_model=CategoriaOut)
def editar(cat_id: int, data: CategoriaIn, db: Session = Depends(get_db)):
    c = db.get(Categoria, cat_id)
    if not c:
        raise HTTPException(404, "Categoría no encontrada")
    if data.tipo != c.tipo and db.scalar(select(Movimiento.id).where(Movimiento.categoria_id == c.id).limit(1)):
        raise HTTPException(409, "No se puede cambiar el tipo de una categoría con movimientos")
    for k, v in data.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return c


@router.delete("/{cat_id}", status_code=204)
def borrar(cat_id: int, mover_a: int | None = None, db: Session = Depends(get_db)):
    """Borra la categoría. Si tiene movimientos, hay que indicar `mover_a` (otra categoría del mismo tipo)."""
    c = db.get(Categoria, cat_id)
    if not c:
        raise HTTPException(404, "Categoría no encontrada")
    usada = db.scalar(select(Movimiento.id).where(Movimiento.categoria_id == c.id).limit(1)) or db.scalar(
        select(Recurrente.id).where(Recurrente.categoria_id == c.id).limit(1)
    )
    if usada:
        destino = db.get(Categoria, mover_a) if mover_a else None
        if not destino or destino.tipo != c.tipo or destino.id == c.id:
            raise HTTPException(409, "La categoría tiene movimientos: elige otra categoría del mismo tipo para moverlos")
        db.execute(update(Movimiento).where(Movimiento.categoria_id == c.id).values(categoria_id=destino.id))
        db.execute(update(Recurrente).where(Recurrente.categoria_id == c.id).values(categoria_id=destino.id))
    db.delete(c)
    db.commit()
