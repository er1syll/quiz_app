"""Bring the database schema up to date. Safe to run on every start.

    ./venv/bin/python migrate.py

Databases created before Alembic was added (tables made by the old
`create_all`) are stamped at the baseline revision first, so their data is
kept and only newer migrations run.
"""
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from database import engine

BASELINE = "0001"


def main() -> None:
    cfg = Config("alembic.ini")
    tables = set(inspect(engine).get_table_names())
    if "alembic_version" not in tables and "users" in tables:
        print(f"Existing pre-Alembic database found: marking it as revision {BASELINE}.")
        command.stamp(cfg, BASELINE)
    command.upgrade(cfg, "head")


if __name__ == "__main__":
    main()
