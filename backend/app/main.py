import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import Base, SessionLocal, engine
from .legacy import migrate_legacy_database
from .routers import accounts, analysis, categories, currencies, data, planning, rules, transactions
from .seed import seed_defaults


@asynccontextmanager
async def lifespan(app: FastAPI):
    migrate_legacy_database(engine)
    Base.metadata.create_all(engine)
    for table in Base.metadata.sorted_tables:  # indexes of tables that already existed
        for index in table.indexes:
            index.create(engine, checkfirst=True)
    with SessionLocal() as db:
        seed_defaults(db)
    yield


app = FastAPI(title="Personal Finance API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=(os.getenv("FINANCE_CORS") or os.getenv("CUENTAS_CORS") or "http://localhost:3000,http://127.0.0.1:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (currencies, accounts, categories, rules, transactions, planning, analysis, data):
    app.include_router(r.router, prefix="/api")


@app.get("/api/health")
def health():
    return {"ok": True}
