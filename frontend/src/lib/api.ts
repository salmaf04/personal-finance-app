import useSWR, { mutate as globalMutate } from "swr";
import type {
  AnalisisMes,
  Categoria,
  Cuenta,
  Moneda,
  MovimientosPage,
  PresupuestoEstado,
  Proyeccion,
  Recurrente,
  Resumen,
  Tasa,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function mensajeError(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d))
      return d.map((e: { msg?: string }) => (e.msg ?? "").replace(/^Value error, /, "")).join(". ");
  }
  return `Error ${status}`;
}

export async function api<T = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`/api${path}`, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, mensajeError(body, res.status));
  return body as T;
}

const fetcher = <T,>(path: string) => api<T>(path);

/** Revalida todos los datos cacheados (tras crear/editar/borrar algo). */
export function refrescarTodo() {
  return globalMutate(() => true);
}

export const useConfig = () => useSWR<{ moneda_base: string }>("/config", fetcher);
export const useMonedas = () => useSWR<Moneda[]>("/monedas", fetcher);
export const useTasas = (codigo: string | null) =>
  useSWR<Tasa[]>(codigo ? `/monedas/${codigo}/tasas` : null, fetcher);
export const useCuentas = () => useSWR<Cuenta[]>("/cuentas", fetcher);
export const useCategorias = () => useSWR<Categoria[]>("/categorias", fetcher);
export const useResumen = () => useSWR<Resumen>("/analisis/resumen", fetcher);
export const useAnalisisMes = (mes: string) => useSWR<AnalisisMes>(`/analisis/mes?mes=${mes}`, fetcher);
export const useTendencia = (meses: number, hasta?: string) =>
  useSWR<Resumen["tendencia"]>(`/analisis/tendencia?meses=${meses}${hasta ? `&hasta=${hasta}` : ""}`, fetcher);
export const useProyeccion = () => useSWR<Proyeccion>("/analisis/proyeccion", fetcher);
export const usePresupuestos = (mes?: string) =>
  useSWR<PresupuestoEstado[]>(`/presupuestos/estado${mes ? `?mes=${mes}` : ""}`, fetcher);
export const useRecurrentes = () => useSWR<Recurrente[]>("/recurrentes", fetcher);
export const usePendientes = () => useSWR<Recurrente[]>("/recurrentes/pendientes", fetcher);

export function useMovimientos(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== "") as [string, string][],
  ).toString();
  return useSWR<MovimientosPage>(`/movimientos?${qs}`, fetcher, { keepPreviousData: true });
}
