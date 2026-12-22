const nf = new Intl.NumberFormat("es", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const compactNf = new Intl.NumberFormat("es", { notation: "compact", maximumFractionDigits: 1 });

export function dinero(n: number | null | undefined, moneda?: string): string {
  const s = nf.format(n ?? 0);
  return moneda ? `${s} ${moneda}` : s;
}

export function compacto(n: number): string {
  return compactNf.format(n);
}

export function hoyISO(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function mesActual(): string {
  return hoyISO().slice(0, 7);
}

export function sumarMes(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function rangoMes(key: string): { desde: string; hasta: string } {
  const [y, m] = key.split("-").map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  return { desde: `${key}-01`, hasta: `${key}-${String(ultimo).padStart(2, "0")}` };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function nombreMes(key: string, largo = false): string {
  const [y, m] = key.split("-").map(Number);
  if (largo) {
    const s = new Date(y, m - 1, 1).toLocaleDateString("es", { month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return `${MESES[m - 1]} ${String(y).slice(2)}`;
}

export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

export function variacion(actual: number, antes: number | null | undefined): number | null {
  if (!antes) return null;
  return ((actual - antes) / antes) * 100;
}

export const TIPOS_CUENTA: Record<string, string> = {
  efectivo: "Efectivo",
  banco: "Banco",
  tarjeta: "Tarjeta",
  ahorro: "Ahorro",
  inversion: "Inversión",
  otro: "Otro",
};

export const FRECUENCIAS: Record<string, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
  anual: "Anual",
};
