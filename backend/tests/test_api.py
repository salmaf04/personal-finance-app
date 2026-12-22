import os
import tempfile
from datetime import date, timedelta

import pytest

_tmp = tempfile.mkdtemp()
os.environ["CUENTAS_DB_URL"] = f"sqlite:///{_tmp}/test.db"

from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c


def cat(client, nombre):
    return next(c["id"] for c in client.get("/api/categorias").json() if c["nombre"] == nombre)


def cuenta(client, nombre, moneda, saldo=0, **kw):
    r = client.post("/api/cuentas", json={"nombre": nombre, "moneda_codigo": moneda, "saldo_inicial": saldo, **kw})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def mov(client, **kw):
    r = client.post("/api/movimientos", json=kw)
    assert r.status_code == 201, r.text
    return r.json()


def test_saldos_y_transferencia_con_cambio(client):
    usd = cuenta(client, "Efectivo USD", "USD", 100)
    cup = cuenta(client, "Tarjeta CUP", "CUP", 1000)
    hoy = date.today().isoformat()
    mov(client, tipo="gasto", fecha=hoy, cuenta_id=cup, monto=400, categoria_id=cat(client, "Comida"))
    # Sin monto_destino se calcula con la tasa (1 USD = 400 CUP)
    t = mov(client, tipo="transferencia", fecha=hoy, cuenta_id=usd, cuenta_destino_id=cup, monto=10)
    assert t["monto_destino"] == 4000

    cuentas = {c["id"]: c for c in client.get("/api/cuentas").json()}
    assert cuentas[usd]["saldo"] == 90
    assert cuentas[cup]["saldo"] == 4600
    assert cuentas[cup]["saldo_base"] == pytest.approx(11.5)

    r = client.get("/api/analisis/resumen").json()
    assert r["patrimonio"] == pytest.approx(101.5)
    assert r["gastos_mes"] == pytest.approx(1.0)  # 400 CUP = 1 USD; la transferencia no es gasto


def test_tasa_historica(client):
    cup = cuenta(client, "CUP", "CUP")
    hoy = date.today()
    hace_40 = hoy - timedelta(days=40)
    client.post("/api/monedas/CUP/tasas", json={"fecha": (hace_40 - timedelta(days=1)).isoformat(), "tasa": 200})
    client.post("/api/monedas/CUP/tasas", json={"fecha": hoy.isoformat(), "tasa": 500})
    c = cat(client, "Comida")
    viejo = mov(client, tipo="gasto", fecha=hace_40.isoformat(), cuenta_id=cup, monto=1000, categoria_id=c)
    nuevo = mov(client, tipo="gasto", fecha=hoy.isoformat(), cuenta_id=cup, monto=1000, categoria_id=c)
    assert viejo["valor_base"] == pytest.approx(5.0)  # 1000 / 200
    assert nuevo["valor_base"] == pytest.approx(2.0)  # 1000 / 500


def test_cambiar_moneda_base(client):
    cuenta(client, "Ahorro EUR", "EUR", 92)
    antes = client.get("/api/analisis/resumen").json()["patrimonio"]
    assert antes == pytest.approx(100)
    assert client.put("/api/config", json={"moneda_base": "EUR"}).status_code == 200
    monedas = {m["codigo"]: m for m in client.get("/api/monedas").json()}
    assert monedas["EUR"]["es_base"]
    assert monedas["USD"]["tasa_actual"] == pytest.approx(1 / 0.92)
    assert monedas["CUP"]["tasa_actual"] == pytest.approx(400 / 0.92)
    assert client.get("/api/analisis/resumen").json()["patrimonio"] == pytest.approx(92)


def test_validaciones(client):
    usd = cuenta(client, "USD", "USD")
    r = client.post("/api/movimientos", json={"tipo": "gasto", "fecha": "2026-01-01", "cuenta_id": usd, "monto": 5})
    assert r.status_code == 422
    r = client.post(
        "/api/movimientos",
        json={"tipo": "gasto", "fecha": "2026-01-01", "cuenta_id": usd, "monto": 5, "categoria_id": cat(client, "Salario")},
    )
    assert r.status_code == 422
    r = client.post(
        "/api/movimientos",
        json={"tipo": "transferencia", "fecha": "2026-01-01", "cuenta_id": usd, "cuenta_destino_id": usd, "monto": 5},
    )
    assert r.status_code == 422


def test_ajuste_de_saldo_no_cuenta_como_gasto(client):
    usd = cuenta(client, "USD", "USD", 100)
    r = client.post(f"/api/cuentas/{usd}/ajustar", json={"saldo_real": 80})
    assert r.status_code == 200 and r.json()["tipo"] == "gasto"
    assert client.get("/api/cuentas").json()[0]["saldo"] == 80
    assert client.get("/api/analisis/resumen").json()["gastos_mes"] == 0


def test_proyeccion_y_presupuesto(client):
    usd = cuenta(client, "USD", "USD", 1000)
    comida, salario = cat(client, "Comida"), cat(client, "Salario")
    hoy = date(2026, 6, 10)
    # 3 meses previos: 300 de gasto y 500 de ingreso cada uno
    for m in (3, 4, 5):
        mov(client, tipo="gasto", fecha=f"2026-0{m}-15", cuenta_id=usd, monto=300, categoria_id=comida)
        mov(client, tipo="ingreso", fecha=f"2026-0{m}-01", cuenta_id=usd, monto=500, categoria_id=salario)
    # Mes actual: 200 en 10 días -> ritmo 20/día -> 600 en 30 días
    mov(client, tipo="gasto", fecha="2026-06-05", cuenta_id=usd, monto=200, categoria_id=comida)
    client.put("/api/presupuestos", json={"categoria_id": comida, "monto_mensual": 400})

    p = client.get("/api/analisis/proyeccion", params={"hoy": hoy.isoformat()}).json()
    assert p["proyeccion_fin_mes"] == pytest.approx(600)
    assert p["gasto_promedio_3m"] == pytest.approx(300)
    assert p["ahorro_mensual_esperado"] == pytest.approx(200)
    assert p["patrimonio_actual"] == pytest.approx(1400)
    assert p["serie_patrimonio"][12]["patrimonio"] == pytest.approx(1400 + 200 * 12)
    textos = " ".join(a["texto"] for a in p["alertas"])
    assert "100% más" in textos
    assert "presupuesto de Comida" in textos


def test_recurrente_registrar(client):
    usd = cuenta(client, "USD", "USD", 100)
    hoy = date.today()
    r = client.post(
        "/api/recurrentes",
        json={"nombre": "Internet", "tipo": "gasto", "cuenta_id": usd, "categoria_id": cat(client, "Comunicaciones"),
              "monto": 15, "frecuencia": "mensual", "proxima_fecha": hoy.isoformat()},
    ).json()
    assert [x["id"] for x in client.get("/api/recurrentes/pendientes").json()] == [r["id"]]
    m = client.post(f"/api/recurrentes/{r['id']}/registrar", json={}).json()
    assert m["monto"] == 15 and m["recurrente_id"] == r["id"]
    assert client.get("/api/recurrentes/pendientes").json() == []
    assert client.get("/api/cuentas").json()[0]["saldo"] == 85


def test_exportar_importar(client):
    usd = cuenta(client, "USD", "USD", 100)
    mov(client, tipo="gasto", fecha="2026-03-01", cuenta_id=usd, monto=12.34, categoria_id=cat(client, "Comida"))
    backup = client.get("/api/datos/exportar").json()
    client.delete("/api/datos/todo")
    assert client.get("/api/cuentas").json() == []
    assert client.post("/api/datos/importar", json=backup).status_code == 200
    assert client.get("/api/cuentas").json()[0]["saldo"] == pytest.approx(87.66)
    assert client.get("/api/datos/movimientos.csv").status_code == 200
