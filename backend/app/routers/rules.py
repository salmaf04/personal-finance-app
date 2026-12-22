from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Category, Rule, Transaction
from ..schemas import RuleApplyResult, RuleIn, RuleOrderIn, RuleOut
from ..services.rules import active_rules, match_rule

router = APIRouter(prefix="/rules", tags=["rules"])


def _validate(db: Session, data: RuleIn) -> None:
    category = db.get(Category, data.category_id)
    if not category:
        raise HTTPException(422, "Category not found")
    if category.type != data.type:
        raise HTTPException(422, "The category does not match the type")


def _get(db: Session, rule_id: int) -> Rule:
    rule = db.get(Rule, rule_id)
    if not rule:
        raise HTTPException(404, "Rule not found")
    return rule


@router.get("", response_model=list[RuleOut])
def list_all(db: Session = Depends(get_db)):
    return db.scalars(select(Rule).order_by(Rule.sort_order, Rule.id)).all()


@router.post("", response_model=RuleOut, status_code=201)
def create(data: RuleIn, db: Session = Depends(get_db)):
    _validate(db, data)
    rule = Rule(**data.model_dump())
    rule.sort_order = (db.scalar(select(func.max(Rule.sort_order))) or 0) + 1  # new rules go last
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.post("/reorder", response_model=list[RuleOut])
def reorder(data: RuleOrderIn, db: Session = Depends(get_db)):
    """Sets the priority of the rules: the first id in the list wins when several rules match."""
    rules = {r.id: r for r in db.scalars(select(Rule))}
    if set(data.ids) != set(rules) or len(data.ids) != len(rules):
        raise HTTPException(422, "The list must contain every rule exactly once")
    for position, rule_id in enumerate(data.ids):
        rules[rule_id].sort_order = position
    db.commit()
    return sorted(rules.values(), key=lambda r: r.sort_order)


@router.put("/{rule_id}", response_model=RuleOut)
def edit(rule_id: int, data: RuleIn, db: Session = Depends(get_db)):
    rule = _get(db, rule_id)
    _validate(db, data)
    for k, v in data.model_dump().items():
        setattr(rule, k, v)
    db.commit()
    return rule


@router.delete("/{rule_id}", status_code=204)
def remove(rule_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, rule_id))
    db.commit()


@router.post("/apply", response_model=RuleApplyResult)
def apply(dry_run: bool = True, db: Session = Depends(get_db)):
    """Re-categorizes existing expenses/income whose note matches a rule.

    With `dry_run` (the default) nothing is saved; the counts tell how many transactions
    match and how many would actually change category.
    """
    rules = active_rules(db)
    matched = changed = 0
    for tx in db.scalars(select(Transaction).where(Transaction.type.in_(("expense", "income")))):
        rule = match_rule(rules, tx.note, tx.type)
        if not rule:
            continue
        matched += 1
        if tx.category_id != rule.category_id:
            changed += 1
            if not dry_run:
                tx.category_id = rule.category_id
    if not dry_run:
        db.commit()
    return RuleApplyResult(matched=matched, changed=changed)
