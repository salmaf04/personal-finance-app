"""Compatibility with data created before the codebase was translated to English.

Two things live here:

* ``migrate_legacy_database``: renames the tables, columns and stored values of an
  old (Spanish) SQLite database in place, so no data is lost.
* ``convert_legacy_backup``: converts an old JSON backup (version 1) into the
  current format (version 2) so it can still be imported.
"""

import shutil
import sqlite3
from pathlib import Path

from sqlalchemy import Engine, inspect

# old table -> (new table, {old column: new column})
TABLES: dict[str, tuple[str, dict[str, str]]] = {
    "config": ("config", {"clave": "key", "valor": "value"}),
    "monedas": ("currencies", {"codigo": "code", "nombre": "name", "simbolo": "symbol"}),
    "tasas_cambio": ("exchange_rates", {"moneda_codigo": "currency_code", "fecha": "date", "tasa": "rate"}),
    "cuentas": (
        "accounts",
        {
            "nombre": "name",
            "tipo": "type",
            "moneda_codigo": "currency_code",
            "saldo_inicial": "initial_balance",
            "incluir_en_total": "include_in_total",
            "archivada": "archived",
            "orden": "sort_order",
            "creada_en": "created_at",
        },
    ),
    "categorias": (
        "categories",
        {
            "nombre": "name",
            "tipo": "type",
            "icono": "icon",
            "excluir_de_analisis": "exclude_from_analysis",
            "archivada": "archived",
        },
    ),
    "movimientos": (
        "transactions",
        {
            "tipo": "type",
            "fecha": "date",
            "cuenta_id": "account_id",
            "monto": "amount",
            "categoria_id": "category_id",
            "cuenta_destino_id": "destination_account_id",
            "monto_destino": "destination_amount",
            "nota": "note",
            "recurrente_id": "recurring_id",
            "creado_en": "created_at",
        },
    ),
    "presupuestos": ("budgets", {"categoria_id": "category_id", "monto_mensual": "monthly_amount"}),
    "recurrentes": (
        "recurring",
        {
            "nombre": "name",
            "tipo": "type",
            "cuenta_id": "account_id",
            "categoria_id": "category_id",
            "monto": "amount",
            "frecuencia": "frequency",
            "proxima_fecha": "next_date",
            "activo": "active",
            "nota": "note",
        },
    ),
}

# (new table, new column) -> {old value: new value}
VALUES: dict[tuple[str, str], dict[str, str]] = {
    ("config", "key"): {"moneda_base": "base_currency"},
    ("accounts", "type"): {
        "efectivo": "cash",
        "banco": "bank",
        "tarjeta": "card",
        "ahorro": "savings",
        "inversion": "investment",
        "otro": "other",
    },
    ("categories", "type"): {"gasto": "expense", "ingreso": "income"},
    ("transactions", "type"): {"gasto": "expense", "ingreso": "income", "transferencia": "transfer"},
    ("recurring", "type"): {"gasto": "expense", "ingreso": "income"},
    ("recurring", "frequency"): {"semanal": "weekly", "quincenal": "biweekly", "mensual": "monthly", "anual": "yearly"},
    # Names of the default (seeded) rows, only when the user never renamed them.
    ("categories", "name"): {
        "Comida": "Food",
        "Transporte": "Transport",
        "Casa y servicios": "Home & utilities",
        "Salud": "Health",
        "Ropa": "Clothing",
        "Ocio": "Entertainment",
        "Comunicaciones": "Communications",
        "Educación": "Education",
        "Regalos": "Gifts",
        "Otros gastos": "Other expenses",
        "Salario": "Salary",
        "Remesa": "Remittance",
        "Ventas y extras": "Sales & extras",
        "Otros ingresos": "Other income",
        "Ajuste de saldo": "Balance adjustment",
    },
    ("currencies", "name"): {"Dólar estadounidense": "US dollar", "Peso cubano": "Cuban peso"},
    ("transactions", "note"): {"Ajuste de saldo": "Balance adjustment"},
}

_BACKUP_BASE_FILE_SUFFIX = ".pre-translation.bak"


def is_legacy_database(engine: Engine) -> bool:
    names = set(inspect(engine).get_table_names())
    return "cuentas" in names and "accounts" not in names


def _backup_file(engine: Engine) -> None:
    """Copy the SQLite file (consistently, WAL included) before touching it."""
    db_path = engine.url.database
    if not db_path or db_path == ":memory:":
        return
    src = Path(db_path)
    dst = src.with_name(src.name + _BACKUP_BASE_FILE_SUFFIX)
    if dst.exists():
        return
    with sqlite3.connect(src) as source, sqlite3.connect(dst) as target:
        source.backup(target)


def migrate_legacy_database(engine: Engine) -> bool:
    """Rename a Spanish-schema database to the English schema. Returns True if it migrated."""
    if not is_legacy_database(engine):
        return False
    _backup_file(engine)
    insp = inspect(engine)
    with engine.begin() as conn:
        # Old explicit indexes (ix_<table>_<column>) are recreated afterwards under the new names.
        for old in TABLES:
            for idx in insp.get_indexes(old):
                if idx["name"] and idx["name"].startswith("ix_"):
                    conn.exec_driver_sql(f'DROP INDEX IF EXISTS "{idx["name"]}"')
        for old, (new, columns) in TABLES.items():
            if old != new:
                conn.exec_driver_sql(f'ALTER TABLE "{old}" RENAME TO "{new}"')
            for old_col, new_col in columns.items():
                conn.exec_driver_sql(f'ALTER TABLE "{new}" RENAME COLUMN "{old_col}" TO "{new_col}"')
        for (table, column), mapping in VALUES.items():
            for old_value, new_value in mapping.items():
                conn.exec_driver_sql(
                    f'UPDATE "{table}" SET "{column}" = ? WHERE "{column}" = ?', (new_value, old_value)
                )
    return True


def convert_legacy_backup(data: dict) -> dict:
    """Convert a version-1 (Spanish) JSON backup to the current format."""
    out: dict = {"version": 2, "exported_at": data.get("exportado_en")}
    for old, (new, columns) in TABLES.items():
        rows = []
        for row in data.get(old, []):
            converted = {}
            for col, value in row.items():
                new_col = columns.get(col, col)
                value = VALUES.get((new, new_col), {}).get(value, value) if isinstance(value, str) else value
                converted[new_col] = value
            rows.append(converted)
        out[new] = rows
    return out
