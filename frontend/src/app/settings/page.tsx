"use client";

import { useRef, useState } from "react";
import { Badge, Button, Card, Dot, ErrorMsg, Field, Input, Loading, Modal, PageHeader, Select } from "@/components/ui";
import { api, refreshAll, useCategories, useConfig, useCurrencies, useRates } from "@/lib/api";
import { shortDate, todayISO } from "@/lib/format";
import type { Category, CategoryIn, Currency } from "@/lib/types";
import { RulesCard } from "@/components/RulesCard";
import { LANGS, useLang, useT, useTx, type Lang } from "@/lib/i18n";

export default function SettingsPage() {
  const t = useT();
  return (
    <>
      <PageHeader title={t("settings.settings")} />
      <div className="grid gap-5 lg:grid-cols-2">
        <LanguageCard />
        <CurrenciesCard />
        <CategoriesCard />
        <RulesCard />
        <DataCard />
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- Language */

function LanguageCard() {
  const t = useT();
  const { lang, setLang } = useLang();
  return (
    <Card title={t("settings.language_title")} className="lg:col-span-2">
      <Field label={t("settings.language_title")} hint={t("settings.language_hint")}>
        <Select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="w-48">
          {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
        </Select>
      </Field>
    </Card>
  );
}

/* ------------------------------------------------------------------ Currencies */

function CurrenciesCard() {
  const t = useT();
  const tx = useTx();
  const { data: currencies } = useCurrencies();
  const { data: config } = useConfig();
  const [history, setHistory] = useState<Currency | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!currencies || !config) return <Card title={t("settings.currencies_and_rates")}><Loading /></Card>;
  const base = config.base_currency;

  async function changeBase(code: string) {
    if (!confirm(t("settings.use_as_the_base_currency", { code }))) return;
    try {
      await api("/config", { method: "PUT", json: { base_currency: code } });
      await refreshAll();
    } catch (e) {
      setError(e);
    }
  }

  async function remove(code: string) {
    if (!confirm(t("settings.delete_currency", { code }))) return;
    try {
      await api(`/currencies/${code}`, { method: "DELETE" });
      await refreshAll();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <Card title={t("settings.currencies_and_exchange_rates")} actions={<Button size="sm" onClick={() => setShowNew(true)}>{t("settings.currency")}</Button>}>
      <Field label={t("settings.base_currency")} hint={t("settings.all_totals_analysis_and_projections")}>
        <Select value={base} onChange={(e) => changeBase(e.target.value)}>
          {currencies.map((m) => <option key={m.code} value={m.code}>{m.code} — {tx("data", m.name)}</option>)}
        </Select>
      </Field>
      <p className="mt-3 mb-2 text-xs text-muted">
        {t("settings.the_rate_shows_how_many", { base })}
      </p>
      <ErrorMsg error={error} />
      <div className="mt-2">
        {currencies.map((m) => (
          <RateRow key={`${m.code}-${m.current_rate}`} m={m} base={base} onHistory={() => setHistory(m)} onRemove={() => remove(m.code)} />
        ))}
      </div>
      <Modal open={!!history} onClose={() => setHistory(null)} title={t("settings.rate_history", { code: history?.code ?? "" })}>
        {history && <RateHistory m={history} base={base} />}
      </Modal>
      <Modal open={showNew} onClose={() => setShowNew(false)} title={t("settings.new_currency")}>
        {showNew && <NewCurrencyForm base={base} onDone={() => setShowNew(false)} />}
      </Modal>
    </Card>
  );
}

function RateRow({ m, base, onHistory, onRemove }: { m: Currency; base: string; onHistory: () => void; onRemove: () => void }) {
  const t = useT();
  const tx = useTx();
  const [value, setValue] = useState(String(m.current_rate));
  const [saved, setSaved] = useState(false);
  const changed = Number(value) !== m.current_rate && Number(value) > 0;

  async function save() {
    await api(`/currencies/${m.code}/rates`, { method: "POST", json: { date: todayISO(), rate: Number(value) } });
    await refreshAll();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line py-2.5 last:border-0">
      <div className="w-28">
        <div className="font-semibold">{m.code} {m.is_base && <Badge>{t("settings.base")}</Badge>}</div>
        <div className="truncate text-xs text-muted">{tx("data", m.name)}</div>
      </div>
      {m.is_base ? (
        <span className="flex-1 text-sm text-muted">1 {base} = 1 {base}</span>
      ) : (
        <>
          <span className="text-sm text-muted">1 {base} =</span>
          <Input type="number" step="any" min="0" value={value} onChange={(e) => setValue(e.target.value)} className="w-28" />
          <span className="text-sm text-muted">{m.code}</span>
          {changed && <Button size="sm" variant="primary" onClick={save}>{t("common.save")}</Button>}
          {saved && <span className="text-xs text-pos">{t("settings.saved")}</span>}
          <span className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={onHistory} title={m.rate_date ? t("settings.last", { date: shortDate(m.rate_date) }) : ""}>{t("settings.history")}</Button>
            <Button size="sm" variant="ghost" onClick={onRemove}>✕</Button>
          </span>
        </>
      )}
    </div>
  );
}

function RateHistory({ m, base }: { m: Currency; base: string }) {
  const t = useT();
  const { data: rates } = useRates(m.code);
  const [date, setDate] = useState(todayISO());
  const [rate, setRate] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/currencies/${m.code}/rates`, { method: "POST", json: { date, rate: Number(rate) } });
      setRate("");
      await refreshAll();
    } catch (err) {
      setError(err);
    }
  }
  async function remove(id: number) {
    try {
      await api(`/rates/${id}`, { method: "DELETE" });
      await refreshAll();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        {t("settings.each_transaction_is_converted_using")}
      </p>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <Field label={t("common.date")}><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`1 ${base} = ? ${m.code}`}><Input type="number" step="any" min="0" required value={rate} onChange={(e) => setRate(e.target.value)} className="w-32" /></Field>
        <Button type="submit" variant="primary">{t("settings.add")}</Button>
      </form>
      <ErrorMsg error={error} />
      <div className="max-h-72 overflow-y-auto">
        {rates?.map((t) => (
          <div key={t.id} className="flex items-center gap-3 border-b border-line py-1.5 text-sm last:border-0">
            <span className="flex-1">{shortDate(t.date)}</span>
            <span className="num font-medium">{t.rate} {m.code}</span>
            <Button size="sm" variant="ghost" onClick={() => remove(t.id)}>✕</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function NewCurrencyForm({ base, onDone }: { base: string; onDone: () => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/currencies", { method: "POST", json: { code, name, rate: Number(rate) } });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("settings.code")}><Input required maxLength={10} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="MLC, MXN, BTC…" /></Field>
        <Field label={t("common.name")}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("settings.freely_convertible_currency")} /></Field>
      </div>
      <Field label={t("settings.rate_1", { base, code: code || "…" })}>
        <Input type="number" step="any" min="0" required value={rate} onChange={(e) => setRate(e.target.value)} />
      </Field>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">{t("settings.create")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ Categories */

function CategoriesCard() {
  const t = useT();
  const tx = useTx();
  const { data: categories } = useCategories();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  if (!categories) return <Card title={t("settings.categories")}><Loading /></Card>;

  return (
    <Card title={t("settings.categories")} actions={<Button size="sm" onClick={() => setEditing("new")}>{t("settings.category")}</Button>}>
      {(["expense", "income"] as const).map((type) => (
        <div key={type} className="mb-3">
          <div className="mb-1 text-xs font-semibold text-muted">{type === "expense" ? t("common.expenses") : t("common.income")}</div>
          <div className="flex flex-wrap gap-1.5">
            {categories.filter((c) => c.type === type).map((c) => (
              <button
                key={c.id}
                onClick={() => setEditing(c)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:bg-surface-2 ${c.archived ? "opacity-50" : ""}`}
              >
                <Dot color={c.color} /> {c.icon} {tx("data", c.name)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("settings.new_category") : t("settings.edit_category")}>
        {editing && <CategoryForm c={editing === "new" ? null : editing} all={categories} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}

function CategoryForm({ c, all, onDone }: { c: Category | null; all: Category[]; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const [f, setF] = useState<CategoryIn>(
    c ?? { name: "", type: "expense", color: "#3d6df2", icon: "", exclude_from_analysis: false, archived: false },
  );
  const [moveTo, setMoveTo] = useState<number | "">("");
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof CategoryIn>(k: K, v: CategoryIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const alternatives = all.filter((x) => x.type === f.type && x.id !== c?.id);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (c) await api(`/categories/${c.id}`, { method: "PUT", json: f });
      else await api("/categories", { method: "POST", json: f });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function remove() {
    if (!c || !confirm(t("settings.delete", { name: c.name }))) return;
    try {
      await api(`/categories/${c.id}${moveTo ? `?move_to=${moveTo}` : ""}`, { method: "DELETE" });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_auto_auto] gap-3">
        <Field label={t("common.name")}><Input required autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label={t("settings.icon")}><Input value={f.icon} maxLength={4} onChange={(e) => set("icon", e.target.value)} className="w-16 text-center" placeholder="🙂" /></Field>
        <Field label={t("common.color")}><Input type="color" value={f.color} onChange={(e) => set("color", e.target.value)} className="h-[38px] w-14 p-1" /></Field>
      </div>
      <Field label={t("common.type")}>
        <Select value={f.type} onChange={(e) => set("type", e.target.value as CategoryIn["type"])}>
          <option value="expense">{t("common.expense")}</option>
          <option value="income">{t("common.income")}</option>
        </Select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.exclude_from_analysis} onChange={(e) => set("exclude_from_analysis", e.target.checked)} />
        {t("settings.exclude_from_analysis_help")}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archived} onChange={(e) => set("archived", e.target.checked)} />
        {t("settings.archived_does_not_appear_when")}
      </label>
      {c && (
        <Field label={t("settings.when_deleting_move_its_transactions")} hint={t("settings.only_needed_if_the_category")}>
          <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value ? Number(e.target.value) : "")}>
            <option value="">—</option>
            {alternatives.map((x) => <option key={x.id} value={x.id}>{x.icon} {tx("data", x.name)}</option>)}
          </Select>
        </Field>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">{t("common.save")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {c && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------- Data */

function DataCard() {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function exportBackup() {
    const data = await api("/data/export");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `personal-finance-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importBackup(file: File) {
    setError(null);
    setMsg(null);
    try {
      const data = JSON.parse(await file.text());
      if (!confirm(t("settings.this_will_replace_all_your"))) return;
      const r = await api<{ transactions: number }>("/data/import", { method: "POST", json: data });
      await refreshAll();
      setMsg(t("settings.backup_imported_transactions", { n: r.transactions }));
    } catch (e) {
      setError(e);
    }
  }

  async function removeAll() {
    if (!confirm(t("settings.delete_all_data_export_a"))) return;
    if (prompt(t("settings.type_delete_to_confirm")) !== "DELETE") return;
    await api("/data/all", { method: "DELETE" });
    await refreshAll();
    setMsg(t("settings.data_deleted"));
  }

  return (
    <Card title={t("settings.data_and_backup")} className="lg:col-span-2">
      <p className="mb-3 text-sm text-muted">
        {t("settings.your_data_is_stored_in")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportBackup}>{t("settings.export_backup_json")}</Button>
        <Button onClick={() => fileRef.current?.click()}>{t("settings.import_backup")}</Button>
        <a href="/api/data/transactions.csv"><Button>{t("settings.export_transactions_csv")}</Button></a>
        <Button variant="danger" onClick={removeAll} className="ml-auto">{t("settings.delete_everything")}</Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importBackup(f);
            e.target.value = "";
          }}
        />
      </div>
      {msg && <p className="mt-3 text-sm text-pos">{msg}</p>}
      <div className="mt-3"><ErrorMsg error={error} /></div>
    </Card>
  );
}
