import os
from collections.abc import Iterator
from decimal import Decimal

from sqlalchemy import BigInteger, String, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator

DATABASE_URL = os.getenv("FINANCE_DB_URL") or os.getenv("CUENTAS_DB_URL") or "sqlite:///./cuentas.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})


@event.listens_for(engine, "connect")
def _sqlite_pragmas(dbapi_conn, _):
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA journal_mode=WAL")
    cur.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


MONEY_SCALE = Decimal(10_000)


class Money(TypeDecorator):
    """Exact amounts: stored as integers in ten-thousandths (4 decimal places)."""

    impl = BigInteger
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return int((Decimal(str(value)) * MONEY_SCALE).to_integral_value())

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return Decimal(value) / MONEY_SCALE


class ExactDecimal(TypeDecorator):
    """Arbitrary-precision decimal stored as text (for exchange rates)."""

    impl = String(40)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return str(Decimal(str(value)).normalize())

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return Decimal(value)
