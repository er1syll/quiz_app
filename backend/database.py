from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

import config

# pool_pre_ping: survive Postgres restarts without "server closed the connection" errors.
engine = create_engine(config.DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
