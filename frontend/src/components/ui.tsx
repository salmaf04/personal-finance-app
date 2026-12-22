"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { useT, useTx } from "@/lib/i18n";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ title, actions, children, className }: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5", className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "pos" | "neg";
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={cx("num mt-1 text-2xl font-semibold", tone === "pos" && "text-pos", tone === "neg" && "text-neg")}>
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "default" | "danger" | "ghost";
  size?: "sm" | "md";
};
export function Button({ variant = "default", size = "md", className, ...props }: BtnProps) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm",
        variant === "primary" && "border-primary bg-primary text-primary-fg hover:brightness-110",
        variant === "default" && "border-line bg-surface hover:bg-surface-2",
        variant === "danger" && "border-neg/50 bg-transparent text-neg hover:bg-neg/10",
        variant === "ghost" && "border-transparent bg-transparent text-muted hover:bg-surface-2 hover:text-fg",
        className,
      )}
    />
  );
}

const inputCls =
  "min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
// Full width unless an explicit width is given (w-28, w-44…).
const widthClass = (className?: string) => (/(^|\s)w-/.test(className ?? "") ? "" : "w-full");

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, widthClass(props.className), props.className)} />;
}
export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, widthClass(props.className), props.className)} />;
}

/** Labeled field. Use `group` when the content is several buttons (not a single input). */
export function Field({ label, children, hint, className, group }: {
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
  group?: boolean;
}) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className={cx("flex flex-col gap-1 text-sm", className)} role={group ? "group" : undefined}>
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </Tag>
  );
}

export function Modal({ open, onClose, title, children, wide }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        "m-auto w-[min(94vw,var(--w))] rounded-2xl border border-line bg-surface p-0 text-fg backdrop:bg-black/50",
      )}
      style={{ ["--w" as string]: wide ? "640px" : "460px" }}
    >
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className="cursor-pointer rounded-md px-2 text-xl text-muted hover:text-fg" aria-label={t("ui.close")}>
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm text-muted">{children}</div>;
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx("rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted", className)}>
      {children}
    </span>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} />;
}

export function Money({ value, currency, signed, className }: {
  value: number;
  currency?: string;
  signed?: "pos" | "neg";
  className?: string;
}) {
  return (
    <span className={cx("num whitespace-nowrap", signed === "pos" && "text-pos", signed === "neg" && "text-neg", className)}>
      {signed === "neg" ? "−" : signed === "pos" ? "+" : ""}
      {formatMoney(value, currency)}
    </span>
  );
}

/** Percentage change with color: for expenses, going up is bad; for income, good. */
export function Delta({ pct, upIsBad = true }: { pct: number | null; upIsBad?: boolean }) {
  if (pct === null || !isFinite(pct)) return <span className="text-muted">—</span>;
  const rises = pct > 0;
  const bad = rises === upIsBad;
  return (
    <span className={cx("num font-medium", Math.abs(pct) < 1 ? "text-muted" : bad ? "text-neg" : "text-pos")}>
      {rises ? "▲" : "▼"} {Math.abs(pct).toFixed(0)}%
    </span>
  );
}

export function Progress({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2">
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
    </div>
  );
}

export function ErrorMsg({ error }: { error: unknown }) {
  const tx = useTx();
  if (!error) return null;
  return (
    <div className="rounded-lg border border-neg/40 bg-neg/10 px-3 py-2 text-sm text-neg">
      {tx("errors", error instanceof Error ? error.message : String(error))}
    </div>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Loading() {
  const t = useT();
  return <div className="py-10 text-center text-sm text-muted">{t("common.loading")}</div>;
}
