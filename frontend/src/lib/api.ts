import useSWR, { mutate as globalMutate } from "swr";
import type {
  MonthAnalysis,
  Category,
  Account,
  Currency,
  TransactionsPage,
  BudgetStatus,
  Projection,
  NetWorthHistory,
  Recurring,
  Rule,
  Summary,
  Rate,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function errorMessage(body: unknown, status: number): string {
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
  if (!res.ok) throw new ApiError(res.status, errorMessage(body, res.status));
  return body as T;
}

const fetcher = <T,>(path: string) => api<T>(path);

/** Revalidates all cached data (after creating/editing/deleting something). */
export function refreshAll() {
  return globalMutate(() => true);
}

export const useConfig = () => useSWR<{ base_currency: string }>("/config", fetcher);
export const useCurrencies = () => useSWR<Currency[]>("/currencies", fetcher);
export const useRates = (code: string | null) =>
  useSWR<Rate[]>(code ? `/currencies/${code}/rates` : null, fetcher);
export const useAccounts = () => useSWR<Account[]>("/accounts", fetcher);
export const useCategories = () => useSWR<Category[]>("/categories", fetcher);
export const useSummary = () => useSWR<Summary>("/analysis/summary", fetcher);
export const useMonthAnalysis = (month: string) => useSWR<MonthAnalysis>(`/analysis/month?month=${month}`, fetcher);
export const useTrend = (months: number, until?: string) =>
  useSWR<Summary["trend"]>(`/analysis/trend?months=${months}${until ? `&until=${until}` : ""}`, fetcher);
export const useProjection = () => useSWR<Projection>("/analysis/projection", fetcher);
export const useBudgets = (month?: string) =>
  useSWR<BudgetStatus[]>(`/budgets/status${month ? `?month=${month}` : ""}`, fetcher);
export const useNetWorthHistory = (months: number) =>
  useSWR<NetWorthHistory>(`/analysis/net-worth-history?months=${months}`, fetcher);
export const useRules = () => useSWR<Rule[]>("/rules", fetcher);
export const useRecurring = () => useSWR<Recurring[]>("/recurring", fetcher);
export const usePending = () => useSWR<Recurring[]>("/recurring/pending", fetcher);

export function useTransactions(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== "") as [string, string][],
  ).toString();
  return useSWR<TransactionsPage>(`/transactions?${qs}`, fetcher, { keepPreviousData: true });
}
