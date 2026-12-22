import datetime as dt
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, model_validator

# Exact Decimal internally, plain number in the JSON (easier on the frontend).
Amount = Annotated[Decimal, PlainSerializer(lambda v: float(v), return_type=float, when_used="json")]
PositiveAmount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]

AccountType = Literal["cash", "bank", "card", "savings", "investment", "other"]
CategoryType = Literal["expense", "income"]
TransactionType = Literal["expense", "income", "transfer"]
Frequency = Literal["weekly", "biweekly", "monthly", "yearly"]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Config ----------
class ConfigOut(BaseModel):
    base_currency: str


class ConfigIn(BaseModel):
    base_currency: str


# ---------- Currencies ----------
class CurrencyIn(BaseModel):
    code: Annotated[str, Field(min_length=2, max_length=10)]
    name: str = ""
    symbol: str = ""
    rate: Annotated[Decimal, Field(gt=0)] | None = None


class CurrencyUpdate(BaseModel):
    name: str | None = None
    symbol: str | None = None


class CurrencyOut(BaseModel):
    code: str
    name: str
    symbol: str
    is_base: bool
    current_rate: Amount
    rate_date: dt.date | None


class RateIn(BaseModel):
    date: dt.date
    rate: Annotated[Decimal, Field(gt=0)]


class RateOut(ORM):
    id: int
    currency_code: str
    date: dt.date
    rate: Amount


# ---------- Accounts ----------
class AccountIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=80)]
    type: AccountType = "cash"
    currency_code: str
    initial_balance: Decimal = Decimal(0)
    color: Color = "#3d6df2"
    include_in_total: bool = True
    archived: bool = False
    sort_order: int = 0


class AccountOut(ORM):
    id: int
    name: str
    type: str
    currency_code: str
    initial_balance: Amount
    color: str
    include_in_total: bool
    archived: bool
    sort_order: int
    balance: Amount = Decimal(0)
    base_balance: Amount = Decimal(0)
    transaction_count: int = 0


class BalanceAdjustmentIn(BaseModel):
    actual_balance: Decimal
    date: dt.date | None = None


# ---------- Categories ----------
class CategoryIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=60)]
    type: CategoryType
    color: Color = "#888888"
    icon: str = ""
    exclude_from_analysis: bool = False
    archived: bool = False


class CategoryOut(ORM):
    id: int
    name: str
    type: str
    color: str
    icon: str
    exclude_from_analysis: bool
    archived: bool


# ---------- Rules ----------
class RuleIn(BaseModel):
    pattern: Annotated[str, Field(min_length=1, max_length=100)]
    type: CategoryType
    category_id: int
    active: bool = True
    sort_order: int = 0


class RuleOut(ORM):
    id: int
    pattern: str
    type: str
    category_id: int
    active: bool
    sort_order: int


class RuleOrderIn(BaseModel):
    ids: list[int]


class RuleApplyResult(BaseModel):
    matched: int
    changed: int


# ---------- Transactions ----------
class TransactionIn(BaseModel):
    type: TransactionType
    date: dt.date
    account_id: int
    amount: PositiveAmount
    category_id: int | None = None
    destination_account_id: int | None = None
    destination_amount: PositiveAmount | None = None
    note: Annotated[str, Field(max_length=300)] = ""

    @model_validator(mode="after")
    def _validar(self):
        if self.type == "transfer":
            if self.destination_account_id is None:
                raise ValueError("A transfer needs a destination account")
            if self.destination_account_id == self.account_id:
                raise ValueError("Source and destination accounts must be different")
            self.category_id = None
        else:
            self.destination_account_id = None
            self.destination_amount = None
        return self


class TransactionOut(ORM):
    id: int
    type: str
    date: dt.date
    account_id: int
    amount: Amount
    category_id: int | None
    destination_account_id: int | None
    destination_amount: Amount | None
    note: str
    recurring_id: int | None
    base_value: Amount = Decimal(0)


class TransactionsPage(BaseModel):
    items: list[TransactionOut]
    total: int
    total_income_base: Amount
    total_expenses_base: Amount


# ---------- Budgets ----------
class BudgetIn(BaseModel):
    category_id: int
    monthly_amount: PositiveAmount


class BudgetOut(ORM):
    id: int
    category_id: int
    monthly_amount: Amount


class BudgetStatus(BaseModel):
    id: int
    category_id: int
    category: str
    color: str
    limit: Amount
    spent: Amount
    projected: Amount
    percentage: float
    status: Literal["ok", "near_limit", "exceeded", "on_track_to_exceed"]


# ---------- Recurring ----------
class RecurringIn(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=80)]
    type: CategoryType
    account_id: int
    category_id: int
    amount: PositiveAmount
    frequency: Frequency = "monthly"
    next_date: dt.date
    active: bool = True
    note: str = ""


class RecurringOut(ORM):
    id: int
    name: str
    type: str
    account_id: int
    category_id: int
    amount: Amount
    frequency: str
    next_date: dt.date
    active: bool
    note: str
    base_monthly_amount: Amount = Decimal(0)


class RecordRecurringIn(BaseModel):
    amount: PositiveAmount | None = None
    date: dt.date | None = None
