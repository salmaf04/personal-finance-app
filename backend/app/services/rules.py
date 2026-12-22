"""Auto-categorization rules: "if the note contains X, use category Y"."""

import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Category, Rule


def normalize(text: str) -> str:
    """Lowercase and strip accents so "Gasolína" matches "gasolina"."""
    decomposed = unicodedata.normalize("NFD", text.casefold())
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn").strip()


def active_rules(db: Session, type_: str | None = None) -> list[Rule]:
    q = select(Rule).where(Rule.active.is_(True)).order_by(Rule.sort_order, Rule.id)
    if type_:
        q = q.where(Rule.type == type_)
    return list(db.scalars(q))


def match_rule(rules: list[Rule], note: str, type_: str) -> Rule | None:
    """First rule (by sort order, then id) of the given type whose pattern is contained in the note."""
    text = normalize(note)
    if not text:
        return None
    for rule in rules:
        if rule.type == type_ and normalize(rule.pattern) in text:
            return rule
    return None


def match_category(db: Session, note: str, type_: str) -> int | None:
    rule = match_rule(active_rules(db, type_), note, type_)
    if not rule:
        return None
    category = db.get(Category, rule.category_id)
    return category.id if category and category.type == type_ else None
