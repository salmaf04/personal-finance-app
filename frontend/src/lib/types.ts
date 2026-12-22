export type AccountType = "cash" | "bank" | "card" | "savings" | "investment" | "other";
export type CategoryType = "expense" | "income";
export type TransactionType = "expense" | "income" | "transfer";
export type Frequency = "weekly" | "biweekly" | "monthly" | "yearly";

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  is_base: boolean;
  current_rate: number;
  rate_date: string | null;
}

export interface Rate {
  id: number;
  currency_code: string;
  date: string;
  rate: number;
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  currency_code: string;
  initial_balance: number;
  color: string;
  include_in_total: boolean;
  archived: boolean;
  sort_order: number;
  balance: number;
  base_balance: number;
  transaction_count: number;
}
export type AccountIn = Omit<Account, "id" | "balance" | "base_balance" | "transaction_count">;

export interface Category {
  id: number;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
  exclude_from_analysis: boolean;
  archived: boolean;
}
export type CategoryIn = Omit<Category, "id">;

export interface Transaction {
  id: number;
  type: TransactionType;
  date: string;
  account_id: number;
  amount: number;
  category_id: number | null;
  destination_account_id: number | null;
  destination_amount: number | null;
  note: string;
  recurring_id: number | null;
  base_value: number;
}
export interface TransactionIn {
  type: TransactionType;
  date: string;
  account_id: number;
  amount: number;
  category_id?: number | null;
  destination_account_id?: number | null;
  destination_amount?: number | null;
  note: string;
}
export interface TransactionsPage {
  items: Transaction[];
  total: number;
  total_income_base: number;
  total_expenses_base: number;
}

export interface BudgetStatus {
  id: number;
  category_id: number;
  category: string;
  color: string;
  limit: number;
  spent: number;
  projected: number;
  percentage: number;
  status: "ok" | "near_limit" | "exceeded" | "on_track_to_exceed";
}

export interface Recurring {
  id: number;
  name: string;
  type: CategoryType;
  account_id: number;
  category_id: number;
  amount: number;
  frequency: Frequency;
  next_date: string;
  active: boolean;
  note: string;
  base_monthly_amount: number;
}
export type RecurringIn = Omit<Recurring, "id" | "base_monthly_amount">;

export interface CategoryTotal {
  category_id: number;
  name: string;
  color: string;
  icon: string;
  total: number;
  percentage: number;
  previous_month: number;
  avg_3m: number | null;
  projected?: number;
}

export interface TrendPoint {
  month: string;
  income: number;
  expenses: number;
  savings: number;
}

export interface Summary {
  base_currency: string;
  net_worth: number;
  by_currency: { currency: string; total: number; total_base: number }[];
  month: string;
  month_income: number;
  month_expenses: number;
  month_savings: number;
  previous_month_income: number;
  previous_month_expenses: number;
  trend: TrendPoint[];
  top_categories: CategoryTotal[];
}

export interface MonthAnalysis {
  month: string;
  income: number;
  expenses: number;
  savings: number;
  savings_rate: number | null;
  previous_month_income: number;
  previous_month_expenses: number;
  categories: CategoryTotal[];
  daily: { day: number; expense: number; cumulative: number }[];
  previous_month_daily: { day: number; expense: number; cumulative: number }[];
}

export interface Alert {
  level: "warning" | "good" | "info";
  code: string;
  text: string;
  params: Record<string, string>;
}

export interface Projection {
  month: string;
  days_in_month: number;
  days_elapsed: number;
  spent: number;
  earned: number;
  pending_recurring_expenses: number;
  pending_recurring_income: number;
  variable_daily_pace: number;
  projected_month_end: number;
  simple_projection: number;
  avg_expenses_3m: number | null;
  avg_expenses_6m: number | null;
  avg_income_3m: number | null;
  months_with_history: number;
  monthly_trend: number | null;
  expected_monthly_expenses: number;
  expected_monthly_income: number;
  expected_monthly_savings: number;
  expenses_12_months: number;
  savings_12_months: number;
  current_net_worth: number;
  months_of_runway: number | null;
  monthly_expense_commitments: number;
  monthly_income_commitments: number;
  net_worth_series: { month: string; net_worth: number }[];
  categories: (CategoryTotal & { projected: number })[];
  alerts: Alert[];
}

export interface Rule {
  id: number;
  pattern: string;
  type: CategoryType;
  category_id: number;
  active: boolean;
  sort_order: number;
}
export type RuleIn = Omit<Rule, "id">;
export interface RuleApplyResult {
  matched: number;
  changed: number;
}

export interface NetWorthPoint {
  month: string;
  net_worth: number;
  net_worth_current_rates: number;
  by_currency: Record<string, number>;
}
export interface NetWorthHistory {
  base_currency: string;
  points: NetWorthPoint[];
}
