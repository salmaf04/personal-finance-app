import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import Base, SessionLocal, engine
from .routers import accounts, analysis, categories, currencies, data, planning, transactions
from .seed import sembrar


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        sembrar(db)
    yield


app = FastAPI(title="Mis Cuentas API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CUENTAS_CORS", "http://localhost:3000,http://127.0.0.1:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (currencies, accounts, categories, transactions, planning, analysis, data):
    app.include_router(r.router, prefix="/api")


@app.get("/api/salud")
def salud():
    return {"ok": True}
