import os
import tempfile
import datetime as dt

import pytest

_tmp = tempfile.mkdtemp()
os.environ["FINANCE_DB_URL"] = f"sqlite:///{_tmp}/test.db"

from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c


def cat(client, name):
    return next(c["id"] for c in client.get("/api/categories").json() if c["name"] == name)


def account(client, name, currency, balance=0, **kw):
    r = client.post("/api/accounts", json={"name": name, "currency_code": currency, "initial_balance": balance, **kw})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def txn(client, **kw):
    r = client.post("/api/transactions", json=kw)
    assert r.status_code == 201, r.text
    return r.json()


def test_balances_and_transfer_with_exchange(client):
    usd = account(client, "Cash USD", "USD", 100)
    cup = account(client, "Card CUP", "CUP", 1000)
    today = dt.date.today().isoformat()
    txn(client, type="expense", date=today, account_id=cup, amount=400, category_id=cat(client, "Food"))
    # Without destination_amount it is computed from the rate (1 USD = 400 CUP)
    t = txn(client, type="transfer", date=today, account_id=usd, destination_account_id=cup, amount=10)
    assert t["destination_amount"] == 4000

    accounts = {c["id"]: c for c in client.get("/api/accounts").json()}
    assert accounts[usd]["balance"] == 90
    assert accounts[cup]["balance"] == 4600
    assert accounts[cup]["base_balance"] == pytest.approx(11.5)

    r = client.get("/api/analysis/summary").json()
    assert r["net_worth"] == pytest.approx(101.5)
    assert r["month_expenses"] == pytest.approx(1.0)  # 400 CUP = 1 USD; the transfer is not an expense


def test_historical_rate(client):
    cup = account(client, "CUP", "CUP")
    today = dt.date.today()
    ago_40 = today - dt.timedelta(days=40)
    client.post("/api/currencies/CUP/rates", json={"date": (ago_40 - dt.timedelta(days=1)).isoformat(), "rate": 200})
    client.post("/api/currencies/CUP/rates", json={"date": today.isoformat(), "rate": 500})
    c = cat(client, "Food")
    old = txn(client, type="expense", date=ago_40.isoformat(), account_id=cup, amount=1000, category_id=c)
    new = txn(client, type="expense", date=today.isoformat(), account_id=cup, amount=1000, category_id=c)
    assert old["base_value"] == pytest.approx(5.0)  # 1000 / 200
    assert new["base_value"] == pytest.approx(2.0)  # 1000 / 500


def test_change_base_currency(client):
    account(client, "Savings EUR", "EUR", 92)
    before = client.get("/api/analysis/summary").json()["net_worth"]
    assert before == pytest.approx(100)
    assert client.put("/api/config", json={"base_currency": "EUR"}).status_code == 200
    currencies = {m["code"]: m for m in client.get("/api/currencies").json()}
    assert currencies["EUR"]["is_base"]
    assert currencies["USD"]["current_rate"] == pytest.approx(1 / 0.92)
    assert currencies["CUP"]["current_rate"] == pytest.approx(400 / 0.92)
    assert client.get("/api/analysis/summary").json()["net_worth"] == pytest.approx(92)


def test_validations(client):
    usd = account(client, "USD", "USD")
    r = client.post("/api/transactions", json={"type": "expense", "date": "2026-01-01", "account_id": usd, "amount": 5})
    assert r.status_code == 422
    r = client.post(
        "/api/transactions",
        json={"type": "expense", "date": "2026-01-01", "account_id": usd, "amount": 5, "category_id": cat(client, "Salary")},
    )
    assert r.status_code == 422
    r = client.post(
        "/api/transactions",
        json={"type": "transfer", "date": "2026-01-01", "account_id": usd, "destination_account_id": usd, "amount": 5},
    )
    assert r.status_code == 422


def test_balance_adjustment_does_not_count_as_expense(client):
    usd = account(client, "USD", "USD", 100)
    r = client.post(f"/api/accounts/{usd}/adjust", json={"actual_balance": 80})
    assert r.status_code == 200 and r.json()["type"] == "expense"
    assert client.get("/api/accounts").json()[0]["balance"] == 80
    assert client.get("/api/analysis/summary").json()["month_expenses"] == 0


def test_projection_and_budget(client):
    usd = account(client, "USD", "USD", 1000)
    food, salary = cat(client, "Food"), cat(client, "Salary")
    today = dt.date(2026, 6, 10)
    # 3 previous months: 300 of expenses and 500 of income each
    for m in (3, 4, 5):
        txn(client, type="expense", date=f"2026-0{m}-15", account_id=usd, amount=300, category_id=food)
        txn(client, type="income", date=f"2026-0{m}-01", account_id=usd, amount=500, category_id=salary)
    # Current month: 200 in 10 days -> pace 20/day -> 600 in 30 days
    txn(client, type="expense", date="2026-06-05", account_id=usd, amount=200, category_id=food)
    client.put("/api/budgets", json={"category_id": food, "monthly_amount": 400})

    p = client.get("/api/analysis/projection", params={"today": today.isoformat()}).json()
    assert p["projected_month_end"] == pytest.approx(600)
    assert p["avg_expenses_3m"] == pytest.approx(300)
    assert p["expected_monthly_savings"] == pytest.approx(200)
    assert p["current_net_worth"] == pytest.approx(1400)
    assert p["net_worth_series"][12]["net_worth"] == pytest.approx(1400 + 200 * 12)
    texts = " ".join(a["text"] for a in p["alerts"])
    assert "100% more" in texts
    assert "budget for Food" in texts


def test_record_recurring(client):
    usd = account(client, "USD", "USD", 100)
    today = dt.date.today()
    r = client.post(
        "/api/recurring",
        json={"name": "Internet", "type": "expense", "account_id": usd, "category_id": cat(client, "Communications"),
              "amount": 15, "frequency": "monthly", "next_date": today.isoformat()},
    ).json()
    assert [x["id"] for x in client.get("/api/recurring/pending").json()] == [r["id"]]
    m = client.post(f"/api/recurring/{r['id']}/record", json={}).json()
    assert m["amount"] == 15 and m["recurring_id"] == r["id"]
    assert client.get("/api/recurring/pending").json() == []
    assert client.get("/api/accounts").json()[0]["balance"] == 85


def test_export_import(client):
    usd = account(client, "USD", "USD", 100)
    txn(client, type="expense", date="2026-03-01", account_id=usd, amount=12.34, category_id=cat(client, "Food"))
    backup = client.get("/api/data/export").json()
    client.delete("/api/data/all")
    assert client.get("/api/accounts").json() == []
    assert client.post("/api/data/import", json=backup).status_code == 200
    assert client.get("/api/accounts").json()[0]["balance"] == pytest.approx(87.66)
    assert client.get("/api/data/transactions.csv").status_code == 200


def test_import_backup_made_before_the_english_rename(client):
    old = {
        "version": 1,
        "exportado_en": "2026-03-01T10:00:00",
        "config": [{"clave": "moneda_base", "valor": "USD"}],
        "monedas": [{"codigo": "USD", "nombre": "Dólar estadounidense", "simbolo": "$"}],
        "tasas_cambio": [],
        "cuentas": [{"id": 1, "nombre": "Efectivo", "tipo": "efectivo", "moneda_codigo": "USD", "saldo_inicial": "100",
                     "color": "#3d6df2", "incluir_en_total": True, "archivada": False, "orden": 0,
                     "creada_en": "2026-01-01T00:00:00"}],
        "categorias": [{"id": 1, "nombre": "Comida", "tipo": "gasto", "color": "#f2994a", "icono": "",
                        "excluir_de_analisis": False, "archivada": False}],
        "recurrentes": [],
        "movimientos": [{"id": 1, "tipo": "gasto", "fecha": "2026-03-01", "cuenta_id": 1, "monto": "12.34", "categoria_id": 1,
                         "cuenta_destino_id": None, "monto_destino": None, "nota": "", "recurrente_id": None,
                         "creado_en": "2026-03-01T00:00:00"}],
        "presupuestos": [],
    }
    assert client.post("/api/data/import", json=old).status_code == 200
    account = client.get("/api/accounts").json()[0]
    assert account["name"] == "Efectivo" and account["type"] == "cash"
    assert account["balance"] == pytest.approx(87.66)
    assert client.get("/api/categories").json()[0]["name"] == "Food"


def rule(client, pattern, category, type="expense", **kw):
    r = client.post("/api/rules", json={"pattern": pattern, "type": type, "category_id": category, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def test_rule_fills_the_category_when_none_is_given(client):
    usd = account(client, "USD", "USD", 100)
    transport, food = cat(client, "Transport"), cat(client, "Food")
    rule(client, "gasolina", transport)
    # case and accents do not matter
    t = txn(client, type="expense", date="2026-03-01", account_id=usd, amount=10, note="Gasolína del carro")
    assert t["category_id"] == transport
    # an explicit category always wins over the rules
    t = txn(client, type="expense", date="2026-03-01", account_id=usd, amount=10, note="gasolina", category_id=food)
    assert t["category_id"] == food
    # no rule matches and no category: still an error
    r = client.post("/api/transactions", json={"type": "expense", "date": "2026-03-01", "account_id": usd, "amount": 5, "note": "otra cosa"})
    assert r.status_code == 422


def test_rules_respect_type_order_and_active_flag(client):
    usd = account(client, "USD", "USD")
    food, transport, salary = cat(client, "Food"), cat(client, "Transport"), cat(client, "Salary")
    first = rule(client, "super", food, sort_order=0)
    rule(client, "super", transport, sort_order=1)
    rule(client, "super", salary, type="income")
    assert txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, note="super mercado")["category_id"] == food
    assert txn(client, type="income", date="2026-03-01", account_id=usd, amount=1, note="super bonus")["category_id"] == salary
    client.put(f"/api/rules/{first['id']}", json={**first, "active": False})
    assert txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, note="super mercado")["category_id"] == transport


def test_rule_category_must_match_its_type(client):
    r = client.post("/api/rules", json={"pattern": "x", "type": "expense", "category_id": cat(client, "Salary")})
    assert r.status_code == 422


def test_apply_rules_to_existing_transactions(client):
    usd = account(client, "USD", "USD", 100)
    food, transport = cat(client, "Food"), cat(client, "Transport")
    a = txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, note="gasolina", category_id=food)
    txn(client, type="expense", date="2026-03-02", account_id=usd, amount=1, note="gasolina", category_id=transport)
    txn(client, type="expense", date="2026-03-03", account_id=usd, amount=1, note="pan", category_id=food)
    rule(client, "gasolina", transport)
    preview = client.post("/api/rules/apply").json()  # dry run by default
    assert preview == {"matched": 2, "changed": 1}
    assert client.get("/api/transactions").json()["items"][-1]["category_id"] == food  # nothing saved yet
    assert client.post("/api/rules/apply", params={"dry_run": False}).json() == {"matched": 2, "changed": 1}
    items = {t["id"]: t for t in client.get("/api/transactions").json()["items"]}
    assert items[a["id"]]["category_id"] == transport


def test_rules_follow_a_deleted_category_and_survive_a_backup(client):
    usd = account(client, "USD", "USD")
    food, other = cat(client, "Food"), cat(client, "Other expenses")
    rule(client, "pan", food)
    txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, category_id=food)
    assert client.delete(f"/api/categories/{food}", params={"move_to": other}).status_code == 204
    assert client.get("/api/rules").json()[0]["category_id"] == other
    backup = client.get("/api/data/export").json()
    assert len(backup["rules"]) == 1
    client.delete("/api/data/all")
    assert client.get("/api/rules").json() == []
    assert client.post("/api/data/import", json=backup).status_code == 200
    assert client.get("/api/rules").json()[0]["pattern"] == "pan"


def test_reorder_rules_changes_which_one_wins(client):
    usd = account(client, "USD", "USD")
    food, transport = cat(client, "Food"), cat(client, "Transport")
    a, b = rule(client, "super", food), rule(client, "super", transport)
    assert b["sort_order"] > a["sort_order"]  # new rules go last
    assert txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, note="super")["category_id"] == food
    r = client.post("/api/rules/reorder", json={"ids": [b["id"], a["id"]]})
    assert r.status_code == 200 and [x["id"] for x in r.json()] == [b["id"], a["id"]]
    assert txn(client, type="expense", date="2026-03-01", account_id=usd, amount=1, note="super")["category_id"] == transport
    assert client.post("/api/rules/reorder", json={"ids": [a["id"]]}).status_code == 422


def test_net_worth_history_is_rebuilt_from_transactions_and_rates(client):
    usd = account(client, "USD", "USD", 100)
    cup = account(client, "CUP", "CUP", 4000)
    food, salary = cat(client, "Food"), cat(client, "Salary")
    txn(client, type="expense", date="2026-03-15", account_id=usd, amount=30, category_id=food)
    txn(client, type="income", date="2026-05-02", account_id=usd, amount=50, category_id=salary)
    # 10 USD moved to the CUP account during April (400 CUP per USD at that time)
    txn(client, type="transfer", date="2026-04-10", account_id=usd, destination_account_id=cup, amount=10, destination_amount=4000)
    client.post("/api/currencies/CUP/rates", json={"date": "2026-01-01", "rate": 400})
    client.post("/api/currencies/CUP/rates", json={"date": "2026-05-01", "rate": 500})
    client.post("/api/currencies/CUP/rates", json={"date": "2026-06-20", "rate": 400})  # the latest rate (after "today")

    h = client.get("/api/analysis/net-worth-history", params={"months": 4, "today": "2026-06-10"}).json()
    assert h["base_currency"] == "USD"
    assert [p["month"] for p in h["points"]] == ["2026-03", "2026-04", "2026-05", "2026-06"]
    nw = [p["net_worth"] for p in h["points"]]
    # Mar: USD 70 + CUP 4000/400; Apr: USD 60 + CUP 8000/400; May and Jun: USD 110 + CUP 8000/500
    assert nw == pytest.approx([80, 80, 126, 126])
    # at the latest rate (400 CUP/USD) the currency move disappears
    assert [p["net_worth_current_rates"] for p in h["points"]] == pytest.approx([80, 80, 130, 130])
    assert h["points"][1]["by_currency"] == {"USD": pytest.approx(60), "CUP": pytest.approx(20)}
    # a short window never starts before the requested months
    short = client.get("/api/analysis/net-worth-history", params={"months": 2, "today": "2026-06-10"}).json()["points"]
    assert [p["month"] for p in short] == ["2026-05", "2026-06"]
