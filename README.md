# 💰 Personal Finance (Mis Cuentas)

Aplicación de finanzas personales multi-moneda: ingresos, gastos, transferencias y cambios de moneda, con análisis de en qué gastas y proyecciones a futuro.

- **Backend:** Python + FastAPI + SQLAlchemy + SQLite (`backend/`)
- **Frontend:** Next.js + TypeScript + Tailwind + SWR + Recharts, gestionado con pnpm (`frontend/`)

## Requisitos

- [uv](https://docs.astral.sh/uv/) (gestiona Python y las dependencias del backend)
- Node.js 20+ y pnpm

## Puesta en marcha

```bash
pnpm bootstrap  # instala dependencias de la raíz, frontend y backend (solo la primera vez)
pnpm dev        # arranca API (puerto 8765) y web (puerto 3000) a la vez
```

Abre http://localhost:3000. La documentación interactiva de la API está en http://127.0.0.1:8765/docs.

Otros comandos:

| Comando        | Qué hace                                  |
| -------------- | ----------------------------------------- |
| `pnpm test`    | Tests del backend (pytest)                |
| `pnpm build`   | Compila el frontend para producción       |
| `pnpm dev:api` | Solo el backend                           |
| `pnpm dev:web` | Solo el frontend                          |

## Cómo funciona

- **Cuentas:** cada cuenta tiene una moneda (efectivo, tarjeta, banco, ahorro, inversión…). Puedes archivarlas o excluirlas del total.
- **Monedas y tasas:** eliges una moneda principal; las demás tienen un **historial de tasas** (`1 principal = X moneda`). Cada movimiento se convierte con la tasa vigente en su fecha, así los gastos del pasado no cambian cuando la moneda se devalúa.
- **Movimientos:** gasto, ingreso o transferencia. Una transferencia entre monedas distintas es un cambio de moneda y guarda el monto realmente recibido.
- **Ajuste de saldo:** si lo que tienes no coincide con la app, se registra un ajuste que no cuenta como gasto en el análisis.
- **Recurrentes:** gastos/ingresos fijos (alquiler, salario, recargas…). La app avisa cuando toca registrarlos.
- **Presupuestos:** límite mensual por categoría, en moneda principal.
- **Análisis:** gasto por categoría vs mes anterior y promedio, ritmo de gasto diario acumulado, tendencia de 12 meses.
- **Proyección:** gasto estimado a fin de mes (gastado + recurrentes pendientes + ritmo variable), promedios, tendencia lineal, ahorro y patrimonio esperados a 12 meses, meses de autonomía y alertas.

## Datos

La base de datos es `backend/cuentas.db` (SQLite). Desde **Ajustes** puedes exportar/importar un respaldo JSON completo y exportar los movimientos a CSV. Para usar otra ubicación: variable de entorno `CUENTAS_DB_URL` (p. ej. `sqlite:///C:/ruta/cuentas.db`).
