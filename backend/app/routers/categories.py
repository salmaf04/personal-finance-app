from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Category, Recurring, Rule, Transaction
from ..schemas import CategoryIn, CategoryOut

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
def list_all(db: Session = Depends(get_db)):
    return db.scalars(select(Category).order_by(Category.type, Category.archived, Category.name)).all()


@router.post("", response_model=CategoryOut, status_code=201)
def create(data: CategoryIn, db: Session = Depends(get_db)):
    c = Category(**data.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.put("/{cat_id}", response_model=CategoryOut)
def edit(cat_id: int, data: CategoryIn, db: Session = Depends(get_db)):
    c = db.get(Category, cat_id)
    if not c:
        raise HTTPException(404, "Category not found")
    if data.type != c.type and db.scalar(select(Transaction.id).where(Transaction.category_id == c.id).limit(1)):
        raise HTTPException(409, "Cannot change the type of a category that has transactions")
    for k, v in data.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return c


@router.delete("/{cat_id}", status_code=204)
def remove(cat_id: int, move_to: int | None = None, db: Session = Depends(get_db)):
    """Deletes the category. If it has transactions, `move_to` must be given (another category of the same type)."""
    c = db.get(Category, cat_id)
    if not c:
        raise HTTPException(404, "Category not found")
    used = db.scalar(select(Transaction.id).where(Transaction.category_id == c.id).limit(1)) or db.scalar(
        select(Recurring.id).where(Recurring.category_id == c.id).limit(1)
    )
    if used:
        destination = db.get(Category, move_to) if move_to else None
        if not destination or destination.type != c.type or destination.id == c.id:
            raise HTTPException(409, "The category has transactions: choose another category of the same type to move them to")
        db.execute(update(Transaction).where(Transaction.category_id == c.id).values(category_id=destination.id))
        db.execute(update(Recurring).where(Recurring.category_id == c.id).values(category_id=destination.id))
        db.execute(update(Rule).where(Rule.category_id == c.id).values(category_id=destination.id))
    db.delete(c)
    db.commit()
