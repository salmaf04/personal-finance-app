"""The Spanish-schema database (created before the English rename) must migrate without losing data."""

import sqlite3

import pytest
from sqlalchemy import create_engine, event, text

from app.legacy import is_legacy_database, migrate_legacy_database

OLD_SCHEMA = """
CREATE TABLE config (clave VARCHAR(50) NOT NULL, valor VARCHAR(200) NOT NULL, PRIMARY KEY (clave));
CREATE TABLE monedas (codigo VARCHAR(10) NOT NULL, nombre VARCHAR(60) NOT NULL, simbolo VARCHAR(8) NOT NULL, PRIMARY KEY (codigo));
CREATE TABLE tasas_cambio (id INTEGER NOT NULL, moneda_codigo VARCHAR(10) NOT NULL, fecha DATE NOT NULL, tasa VARCHAR(40) NOT NULL,
    PRIMARY KEY (id), UNIQUE (moneda_codigo, fecha), FOREIGN KEY(moneda_codigo) REFERENCES monedas (codigo) ON DELETE CASCADE);
CREATE TABLE categorias (id INTEGER NOT NULL, nombre VARCHAR(60) NOT NULL, tipo VARCHAR(10) NOT NULL, color VARCHAR(9) NOT NULL,
    icono VARCHAR(8) NOT NULL, excluir_de_analisis BOOLEAN NOT NULL, archivada BOOLEAN NOT NULL, PRIMARY KEY (id));
CREATE TABLE cuentas (id INTEGER NOT NULL, nombre VARCHAR(80) NOT NULL, tipo VARCHAR(20) NOT NULL, moneda_codigo VARCHAR(10) NOT NULL,
    saldo_inicial BIGINT NOT NULL, color VARCHAR(9) NOT NULL, incluir_en_total BOOLEAN NOT NULL, archivada BOOLEAN NOT NULL,
    orden INTEGER NOT NULL, creada_en DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, PRIMARY KEY (id),
    FOREIGN KEY(moneda_codigo) REFERENCES monedas (codigo));
CREATE TABLE recurrentes (id INTEGER NOT NULL, nombre VARCHAR(80) NOT NULL, tipo VARCHAR(10) NOT NULL, cuenta_id INTEGER NOT NULL,
    categoria_id INTEGER NOT NULL, monto BIGINT NOT NULL, frecuencia VARCHAR(12) NOT NULL, proxima_fecha DATE NOT NULL,
    activo BOOLEAN NOT NULL, nota VARCHAR(300) NOT NULL, PRIMARY KEY (id),
    FOREIGN KEY(cuenta_id) REFERENCES cuentas (id) ON DELETE CASCADE, FOREIGN KEY(categoria_id) REFERENCES categorias (id));
CREATE TABLE movimientos (id INTEGER NOT NULL, tipo VARCHAR(15) NOT NULL, fecha DATE NOT NULL, cuenta_id INTEGER NOT NULL,
    monto BIGINT NOT NULL, categoria_id INTEGER, cuenta_destino_id INTEGER, monto_destino BIGINT, nota VARCHAR(300) NOT NULL,
    recurrente_id INTEGER, creado_en DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, PRIMARY KEY (id),
    FOREIGN KEY(cuenta_id) REFERENCES cuentas (id) ON DELETE CASCADE, FOREIGN KEY(categoria_id) REFERENCES categorias (id),
    FOREIGN KEY(cuenta_destino_id) REFERENCES cuentas (id) ON DELETE CASCADE,
    FOREIGN KEY(recurrente_id) REFERENCES recurrentes (id) ON DELETE SET NULL);
CREATE TABLE presupuestos (id INTEGER NOT NULL, categoria_id INTEGER NOT NULL, monto_mensual BIGINT NOT NULL, PRIMARY KEY (id),
    UNIQUE (categoria_id), FOREIGN KEY(categoria_id) REFERENCES categorias (id) ON DELETE CASCADE);
CREATE INDEX ix_movimientos_fecha ON movimientos (fecha);
CREATE INDEX ix_tasas_cambio_fecha ON tasas_cambio (fecha);

INSERT INTO config VALUES ('moneda_base', 'USD');
INSERT INTO monedas VALUES ('USD', 'Dólar estadounidense', '$'), ('CUP', 'Mi peso', '₱');
INSERT INTO tasas_cambio VALUES (1, 'CUP', '2026-01-01', '400');
INSERT INTO categorias VALUES (1, 'Comida', 'gasto', '#f2994a', '🍽️', 0, 0), (2, 'Mi categoría', 'ingreso', '#219653', '', 0, 0),
    (3, 'Ajuste de saldo', 'gasto', '#9e9e9e', '⚖️', 1, 0);
INSERT INTO cuentas VALUES (1, 'Efectivo', 'efectivo', 'USD', 1000000, '#3d6df2', 1, 0, 0, '2026-01-01 00:00:00'),
    (2, 'Tarjeta', 'tarjeta', 'CUP', 0, '#3d6df2', 1, 0, 1, '2026-01-01 00:00:00');
INSERT INTO recurrentes VALUES (1, 'Internet', 'gasto', 1, 1, 150000, 'mensual', '2026-02-01', 1, '');
INSERT INTO movimientos VALUES (1, 'gasto', '2026-01-05', 1, 120000, 1, NULL, NULL, 'mercado', 1, '2026-01-05 00:00:00'),
    (2, 'transferencia', '2026-01-06', 1, 100000, NULL, 2, 40000000, '', NULL, '2026-01-06 00:00:00');
"""


@pytest.fixture()
def legacy_engine(tmp_path):
    path = tmp_path / "cuentas.db"
    con = sqlite3.connect(path)
    con.executescript(OLD_SCHEMA)
    con.commit()
    con.close()
    engine = create_engine(f"sqlite:///{path}")

    @event.listens_for(engine, "connect")
    def _fk(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    return engine


def test_migration_keeps_every_row(legacy_engine):
    assert is_legacy_database(legacy_engine)
    assert migrate_legacy_database(legacy_engine) is True
    assert not is_legacy_database(legacy_engine)
    assert migrate_legacy_database(legacy_engine) is False  # idempotent

    with legacy_engine.connect() as c:
        q = lambda sql: c.execute(text(sql)).all()  # noqa: E731
        assert q("SELECT key, value FROM config") == [("base_currency", "USD")]
        assert q("SELECT code, name FROM currencies ORDER BY code") == [("CUP", "Mi peso"), ("USD", "US dollar")]
        assert q("SELECT name, type FROM accounts ORDER BY id") == [("Efectivo", "cash"), ("Tarjeta", "card")]
        assert q("SELECT initial_balance FROM accounts WHERE id = 1") == [(1000000,)]  # raw stored integer untouched
        # default names are translated, the user's own category keeps its name
        assert q("SELECT name, type FROM categories ORDER BY id") == [
            ("Food", "expense"),
            ("Mi categoría", "income"),
            ("Balance adjustment", "expense"),
        ]
        assert q("SELECT type, account_id, category_id, destination_account_id, destination_amount, note, recurring_id "
                 "FROM transactions ORDER BY id") == [
            ("expense", 1, 1, None, None, "mercado", 1),
            ("transfer", 1, None, 2, 40000000, "", None),
        ]
        assert q("SELECT frequency, next_date, type FROM recurring") == [("monthly", "2026-02-01", "expense")]
        assert q("SELECT rate FROM exchange_rates") == [("400",)]
        assert q("PRAGMA foreign_key_check") == []


def test_migration_makes_a_backup_copy(legacy_engine, tmp_path):
    migrate_legacy_database(legacy_engine)
    backup = tmp_path / "cuentas.db.pre-translation.bak"
    assert backup.exists()
    con = sqlite3.connect(backup)
    assert con.execute("SELECT COUNT(*) FROM movimientos").fetchone()[0] == 2  # the copy still has the old schema
