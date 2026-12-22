import type { Category, Rule, TransactionType } from "./types";

/** Lowercase and strip accents, same rule the backend uses ("Gasolína" matches "gasolina"). */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Category id chosen by the first active rule (by sort order, then id) that matches the note, or null. */
export function matchRule(
  rules: Rule[],
  note: string,
  type: TransactionType,
  categories: Category[],
): number | null {
  const text = normalize(note);
  if (!text || type === "transfer") return null;
  const ordered = [...rules].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  for (const rule of ordered) {
    if (!rule.active || rule.type !== type || !text.includes(normalize(rule.pattern))) continue;
    const category = categories.find((c) => c.id === rule.category_id);
    if (category && category.type === type) return category.id;
  }
  return null;
}
