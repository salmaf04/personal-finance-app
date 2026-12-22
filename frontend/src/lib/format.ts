let locale = "en-US";
let nf = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
let compactNf = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });

/** Switches number/date formatting to the given UI language ("en" | "es"). */
export function setFormatLocale(lang: string) {
  const next = lang === "es" ? "es" : "en-US";
  if (next === locale) return;
  locale = next;
  nf = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
  compactNf = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
}

export function formatMoney(n: number | null | undefined, currency?: string): string {
  const s = nf.format(n ?? 0);
  return currency ? `${s} ${currency}` : s;
}

export function compact(n: number): string {
  return compactNf.format(n);
}

export function todayISO(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function currentMonth(): string {
  return todayISO().slice(0, 7);
}

export function addMonths(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthRange(key: string): { since: string; until: string } {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { since: `${key}-01`, until: `${key}-${String(last).padStart(2, "0")}` };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthName(key: string, long = false): string {
  const [y, m] = key.split("-").map(Number);
  if (long) {
    const s = new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

export function variation(current: number, before: number | null | undefined): number | null {
  if (!before) return null;
  return ((current - before) / before) * 100;
}

export const ACCOUNT_TYPES: Record<string, string> = {
  cash: "accountTypes.cash",
  bank: "accountTypes.bank",
  card: "accountTypes.card",
  savings: "accountTypes.savings",
  investment: "accountTypes.investment",
  other: "accountTypes.other",
};

export const FREQUENCIES: Record<string, string> = {
  weekly: "frequencies.weekly",
  biweekly: "frequencies.biweekly",
  monthly: "frequencies.monthly",
  yearly: "frequencies.yearly",
};
