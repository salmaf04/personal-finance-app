"use client";

import { useState } from "react";
import { api, refreshAll, useCategories, useRules } from "@/lib/api";
import { useT, useTx } from "@/lib/i18n";
import type { CategoryType, Rule, RuleApplyResult, RuleIn } from "@/lib/types";
import { Badge, Button, Card, cx, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Select } from "./ui";

/** Settings card to manage the auto-categorization rules ("note contains X → category Y"). */
export function RulesCard() {
  const t = useT();
  const tx = useTx();
  const { data: rules } = useRules();
  const { data: categories = [] } = useCategories();
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  /** Moves a rule up/down: the order decides which rule wins when several match the same note. */
  async function move(index: number, delta: number) {
    if (!rules) return;
    const ids = rules.map((r) => r.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    setError(null);
    try {
      await api("/rules/reorder", { method: "POST", json: { ids } });
      await refreshAll();
    } catch (e) {
      setError(e);
    }
  }

  async function applyToExisting() {
    setError(null);
    setMessage(null);
    try {
      const preview = await api<RuleApplyResult>("/rules/apply", { method: "POST" });
      if (!preview.changed) {
        setMessage(t("rules.apply_none"));
        return;
      }
      if (!confirm(t("rules.apply_confirm", { changed: preview.changed, matched: preview.matched }))) return;
      const done = await api<RuleApplyResult>("/rules/apply?dry_run=false", { method: "POST" });
      await refreshAll();
      setMessage(t("rules.applied", { changed: done.changed }));
    } catch (e) {
      setError(e);
    }
  }

  return (
    <Card
      title={t("rules.title")}
      className="lg:col-span-2"
      actions={
        <>
          <Button size="sm" onClick={applyToExisting} disabled={!rules?.length}>{t("rules.apply")}</Button>
          <Button size="sm" onClick={() => setEditing("new")}>{t("rules.add")}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">{t("rules.intro")} {t("rules.order_hint")}</p>
      {!rules ? (
        <Loading />
      ) : !rules.length ? (
        <Empty>{t("rules.empty")}</Empty>
      ) : (
        rules.map((r, index) => {
          const category = categories.find((c) => c.id === r.category_id);
          return (
            <div
              key={r.id}
              className={cx("flex items-center gap-1 border-b border-line last:border-0 hover:bg-surface-2", !r.active && "opacity-50")}
            >
              <div className="flex flex-col">
                <button
                  className="cursor-pointer px-1 text-xs leading-none text-muted hover:text-fg disabled:cursor-default disabled:opacity-25"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  aria-label={t("rules.move_up")}
                  title={t("rules.move_up")}
                >
                  ▲
                </button>
                <button
                  className="cursor-pointer px-1 text-xs leading-none text-muted hover:text-fg disabled:cursor-default disabled:opacity-25"
                  disabled={index === rules.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={t("rules.move_down")}
                  title={t("rules.move_down")}
                >
                  ▼
                </button>
              </div>
              <button
                onClick={() => setEditing(r)}
                className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-2 py-2.5 text-left text-sm"
              >
                <span className="w-5 text-xs text-muted">{index + 1}.</span>
                <span className="text-muted">{t("rules.contains")}</span>
                <b>“{r.pattern}”</b>
                <span className="text-muted">→</span>
                {category && <Dot color={category.color} />}
                <span className="flex-1">{category ? `${category.icon} ${tx("data", category.name)}` : "?"}</span>
                <Badge>{t(r.type === "expense" ? "common.expense" : "common.income_one")}</Badge>
                {!r.active && <Badge>{t("rules.inactive")}</Badge>}
              </button>
            </div>
          );
        })
      )}
      {message && <p className="mt-3 text-sm text-pos">{message}</p>}
      <div className="mt-3"><ErrorMsg error={error} /></div>
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("rules.new_rule") : t("rules.edit_rule")}
      >
        {editing && <RuleForm rule={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}

function RuleForm({ rule, onDone }: { rule: Rule | null; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const { data: categories = [] } = useCategories();
  const [f, setF] = useState<RuleIn>(
    rule ?? { pattern: "", type: "expense", category_id: 0, active: true, sort_order: 0 },
  );
  const [error, setError] = useState<unknown>(null);
  const options = categories.filter((c) => c.type === f.type && (!c.archived || c.id === f.category_id));
  const categoryEffective = options.some((c) => c.id === f.category_id) ? f.category_id : (options[0]?.id ?? 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = { ...f, pattern: f.pattern.trim(), category_id: categoryEffective };
    try {
      if (rule) await api(`/rules/${rule.id}`, { method: "PUT", json: body });
      else await api("/rules", { method: "POST", json: body });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  async function remove() {
    if (!rule || !confirm(t("rules.delete_confirm"))) return;
    await api(`/rules/${rule.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-line text-sm">
        {(["expense", "income"] as CategoryType[]).map((kind) => (
          <button
            type="button"
            key={kind}
            onClick={() => setF((x) => ({ ...x, type: kind }))}
            className={cx(
              "cursor-pointer py-2 font-medium",
              f.type === kind ? (kind === "expense" ? "bg-neg text-white" : "bg-pos text-white") : "text-muted",
            )}
          >
            {t(kind === "expense" ? "common.expense" : "common.income_one")}
          </button>
        ))}
      </div>
      <Field label={t("rules.contains")}>
        <Input
          required
          autoFocus
          maxLength={100}
          value={f.pattern}
          onChange={(e) => setF((x) => ({ ...x, pattern: e.target.value }))}
          placeholder={t("rules.pattern_placeholder")}
        />
      </Field>
      <Field label={t("common.category")}>
        <Select value={categoryEffective} onChange={(e) => setF((x) => ({ ...x, category_id: Number(e.target.value) }))}>
          {options.map((c) => <option key={c.id} value={c.id}>{c.icon} {tx("data", c.name)}</option>)}
        </Select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.active} onChange={(e) => setF((x) => ({ ...x, active: e.target.checked }))} />
        {t("rules.active")}
      </label>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!options.length}>{t("common.save")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {rule && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}
