# 💰 Personal Finance

Multi-currency personal finance app: income, expenses, transfers and currency exchanges, with analysis of where your money goes and projections for the future.

- **Languages:** English and Spanish, selectable in Settings (messages in `frontend/src/messages/{en,es}.json`; `pnpm --dir frontend check:i18n` keeps them in sync).
- **Backend:** Python + FastAPI + SQLAlchemy + SQLite (`backend/`)
- **Frontend:** Next.js + TypeScript + Tailwind + SWR + Recharts, managed with pnpm (`frontend/`)

## Requirements

- [uv](https://docs.astral.sh/uv/) (manages Python and the backend dependencies)
- Node.js 20+ and pnpm

## Getting started

```bash
pnpm bootstrap  # installs root, frontend and backend dependencies (first time only)
pnpm dev        # starts the API (port 8765) and the web app (port 3000) together
```

Open http://localhost:3000. Interactive API docs are at http://127.0.0.1:8765/docs.

Other commands:

| Command        | What it does                         |
| -------------- | ------------------------------------ |
| `pnpm test`    | Backend tests (pytest)               |
| `pnpm build`   | Builds the frontend for production   |
| `pnpm dev:api` | Backend only                         |
| `pnpm dev:web` | Frontend only                        |

## How it works

- **Accounts:** each account has one currency (cash, card, bank, savings, investment…). You can archive them or exclude them from the total.
- **Currencies and rates:** you pick a base currency; the others have a **rate history** (`1 base = X currency`). Each transaction is converted with the rate in effect on its date, so past spending doesn't change when a currency devalues.
- **Transactions:** expense, income or transfer. A transfer between different currencies is a currency exchange and stores the amount actually received.
- **Balance adjustment:** if what you have doesn't match the app, an adjustment is recorded that doesn't count as spending in the analysis.
- **Recurring:** fixed expenses/income (rent, salary, top-ups…). The app tells you when they are due to be recorded.
- **Auto-categorization rules:** "if the note contains X → category Y" (Settings). They fill in the category while you type a note, when the API receives a transaction without a category, and can be applied to existing transactions.
- **Budgets:** monthly limit per category, in the base currency.
- **Analysis:** net worth history (month-end balances rebuilt from your transactions, valued at each date's rates and at today's rates), spending by category vs previous month and average, cumulative daily spending pace, 12-month trend.
- **Projection:** estimated end-of-month spending (spent + pending recurring + variable pace), averages, linear trend, expected savings and net worth over 12 months, months of runway and alerts.

## Data

The database is `backend/cuentas.db` (SQLite). From **Settings** you can export/import a full JSON backup and export transactions to CSV. To use another location, set the `FINANCE_DB_URL` environment variable (e.g. `sqlite:///C:/path/cuentas.db`); CORS origins can be set with `FINANCE_CORS`. The old `CUENTAS_DB_URL` / `CUENTAS_CORS` names still work.

### Upgrading from the Spanish version

A database created by the previous Spanish-named version is migrated automatically the first time the backend starts: tables, columns and stored values are renamed in place and nothing is lost. Before migrating, a copy is saved next to it as `cuentas.db.pre-translation.bak`. JSON backups exported by the old version can still be imported.
