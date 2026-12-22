"use client";

import { useRef, useState } from "react";
import { Badge, Button, Card, Dot, ErrorMsg, Field, Input, Loading, Modal, PageHeader, Select } from "@/components/ui";
import { api, refreshAll, useCategories, useConfig, useCurrencies, useRates } from "@/lib/api";
import { shortDate, todayISO } from "@/lib/format";
import type { Category, CategoryIn, Currency } from "@/lib/types";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-2">
        <CurrenciesCard />
        <CategoriesCard />
        <DataCard />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Currencies */

function CurrenciesCard() {
  const { data: currencies } = useCurrencies();
  const { data: config } = useConfig();
  const [history, setHistory] = useState<Currency | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!currencies || !config) return <Card title="Currencies and rates"><Loading /></Card>;
  const base = config.base_currency;

  async function changeBase(code: string) {
    if (!confirm(`Use ${code} as the base currency? All rates will be recalculated relative to ${code}.`)) return;
    try {
      await api("/config", { method: "PUT", json: { base_currency: code } });
      await refreshAll();
    } catch (e) {
      setError(e);
    }
  }

  async function remove(code: string) {
    if (!confirm(`Delete currency ${code}?`)) return;
    try {
      await api(`/currencies/${code}`, { method: "DELETE" });
      await refreshAll();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <Card title="Currencies and exchange rates" actions={<Button size="sm" onClick={() => setShowNew(true)}>+ Currency</Button>}>
      <Field label="Base currency" hint="All totals, analysis and projections are expressed in this currency.">
        <Select value={base} onChange={(e) => changeBase(e.target.value)}>
          {currencies.map((m) => <option key={m.code} value={m.code}>{m.code} — {m.name}</option>)}
        </Select>
      </Field>
      <p className="mt-3 mb-2 text-xs text-muted">
        The rate shows how many units of each currency equal <b>1 {base}</b>. When it changes (for example, the
        informal rate), record a new one: past transactions keep the rate from their date.
      </p>
      <ErrorMsg error={error} />
      <div className="mt-2">
        {currencies.map((m) => (
          <RateRow key={`${m.code}-${m.current_rate}`} m={m} base={base} onHistory={() => setHistory(m)} onRemove={() => remove(m.code)} />
        ))}
      </div>
      <Modal open={!!history} onClose={() => setHistory(null)} title={`Rate history · ${history?.code}`}>
        {history && <RateHistory m={history} base={base} />}
      </Modal>
      <Modal open={showNew} onClose={() => setShowNew(false)} title="New currency">
        {showNew && <NewCurrencyForm base={base} onDone={() => setShowNew(false)} />}
      </Modal>
    </Card>
  );
}

function RateRow({ m, base, onHistory, onRemove }: { m: Currency; base: string; onHistory: () => void; onRemove: () => void }) {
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
        <div className="font-semibold">{m.code} {m.is_base && <Badge>base</Badge>}</div>
        <div className="truncate text-xs text-muted">{m.name}</div>
      </div>
      {m.is_base ? (
        <span className="flex-1 text-sm text-muted">1 {base} = 1 {base}</span>
      ) : (
        <>
          <span className="text-sm text-muted">1 {base} =</span>
          <Input type="number" step="any" min="0" value={value} onChange={(e) => setValue(e.target.value)} className="w-28" />
          <span className="text-sm text-muted">{m.code}</span>
          {changed && <Button size="sm" variant="primary" onClick={save}>Save</Button>}
          {saved && <span className="text-xs text-pos">✓ Saved</span>}
          <span className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={onHistory} title={m.rate_date ? `Last: ${shortDate(m.rate_date)}` : ""}>History</Button>
            <Button size="sm" variant="ghost" onClick={onRemove}>✕</Button>
          </span>
        </>
      )}
    </div>
  );
}

function RateHistory({ m, base }: { m: Currency; base: string }) {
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
        Each transaction is converted using the rate in effect on its date. You can add rates for past dates so the
        history is exact.
      </p>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <Field label="Date"><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`1 ${base} = ? ${m.code}`}><Input type="number" step="any" min="0" required value={rate} onChange={(e) => setRate(e.target.value)} className="w-32" /></Field>
        <Button type="submit" variant="primary">Add</Button>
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
        <Field label="Code"><Input required maxLength={10} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="MLC, MXN, BTC…" /></Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Freely convertible currency" /></Field>
      </div>
      <Field label={`Rate: 1 ${base} = ? ${code || "…"}`}>
        <Input type="number" step="any" min="0" required value={rate} onChange={(e) => setRate(e.target.value)} />
      </Field>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">Create</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ Categories */

function CategoriesCard() {
  const { data: categories } = useCategories();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  if (!categories) return <Card title="Categories"><Loading /></Card>;

  return (
    <Card title="Categories" actions={<Button size="sm" onClick={() => setEditing("new")}>+ Category</Button>}>
      {(["expense", "income"] as const).map((type) => (
        <div key={type} className="mb-3">
          <div className="mb-1 text-xs font-semibold text-muted">{type === "expense" ? "Expenses" : "Income"}</div>
          <div className="flex flex-wrap gap-1.5">
            {categories.filter((c) => c.type === type).map((c) => (
              <button
                key={c.id}
                onClick={() => setEditing(c)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:bg-surface-2 ${c.archived ? "opacity-50" : ""}`}
              >
                <Dot color={c.color} /> {c.icon} {c.name}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New category" : "Edit category"}>
        {editing && <CategoryForm c={editing === "new" ? null : editing} all={categories} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  );
}

function CategoryForm({ c, all, onDone }: { c: Category | null; all: Category[]; onDone: () => void }) {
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
    if (!c || !confirm(`Delete “${c.name}”?`)) return;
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
        <Field label="Name"><Input required autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Icon"><Input value={f.icon} maxLength={4} onChange={(e) => set("icon", e.target.value)} className="w-16 text-center" placeholder="🙂" /></Field>
        <Field label="Color"><Input type="color" value={f.color} onChange={(e) => set("color", e.target.value)} className="h-[38px] w-14 p-1" /></Field>
      </div>
      <Field label="Type">
        <Select value={f.type} onChange={(e) => set("type", e.target.value as CategoryIn["type"])}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </Select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.exclude_from_analysis} onChange={(e) => set("exclude_from_analysis", e.target.checked)} />
        Exclude from analysis (for example, adjustments or transactions that aren&apos;t real spending)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archived} onChange={(e) => set("archived", e.target.checked)} />
        Archived (does not appear when recording transactions)
      </label>
      {c && (
        <Field label="When deleting, move its transactions to" hint="Only needed if the category has transactions.">
          <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value ? Number(e.target.value) : "")}>
            <option value="">—</option>
            {alternatives.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}
          </Select>
        </Field>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">Save</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
        {c && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>Delete</Button>}
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------- Data */

function DataCard() {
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
      if (!confirm("This will replace ALL your current data with the backup's. Continue?")) return;
      const r = await api<{ transactions: number }>("/data/import", { method: "POST", json: data });
      await refreshAll();
      setMsg(`Backup imported (${r.transactions} transactions).`);
    } catch (e) {
      setError(e);
    }
  }

  async function removeAll() {
    if (!confirm("Delete ALL data? Export a backup first if you need it.")) return;
    if (prompt('Type "DELETE" to confirm') !== "DELETE") return;
    await api("/data/all", { method: "DELETE" });
    await refreshAll();
    setMsg("Data deleted.");
  }

  return (
    <Card title="Data and backup" className="lg:col-span-2">
      <p className="mb-3 text-sm text-muted">
        Your data is stored in a SQLite database on your computer (<code>backend/cuentas.db</code>). Export a
        backup from time to time.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportBackup}>⬇️ Export backup (JSON)</Button>
        <Button onClick={() => fileRef.current?.click()}>⬆️ Import backup</Button>
        <a href="/api/data/transactions.csv"><Button>📄 Export transactions (CSV)</Button></a>
        <Button variant="danger" onClick={removeAll} className="ml-auto">Delete everything</Button>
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
