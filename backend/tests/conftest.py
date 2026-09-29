"""Test setup: a separate Postgres database, built with the real migrations.

    cd backend && ./venv/bin/pip install -r requirements-dev.txt
    ./venv/bin/python -m pytest

Override the database with TEST_DATABASE_URL (the CI workflow does).
"""
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.parse
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg2://postgres:password@localhost/quizapp_test"
)
# Must be set before the app modules import config (env wins over backend/.env).
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=TEST_DATABASE_URL,
    BOT_TOKEN="123456:TEST-TOKEN-FOR-SIGNING",
    DEV_MODE="false",
    JWT_SECRET="test-secret-" + "x" * 32,
    RATE_LIMITS="false",
    ADMIN_TELEGRAM_IDS="900",
)

import pytest  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402


def _create_test_database() -> None:
    url = make_url(TEST_DATABASE_URL)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
        ).scalar()
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin.dispose()


@pytest.fixture(scope="session", autouse=True)
def _database():
    _create_test_database()
    from alembic import command
    from alembic.config import Config

    cwd = os.getcwd()
    os.chdir(BACKEND)  # alembic.ini uses paths relative to backend/
    try:
        command.upgrade(Config("alembic.ini"), "head")
    finally:
        os.chdir(cwd)
    yield


@pytest.fixture(autouse=True)
def _clean_state():
    """Empty every table and forget in-memory games/limits between tests."""
    import live
    import models
    import ratelimit
    from database import engine

    tables = ", ".join(t.name for t in models.Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    live.games.clear()
    ratelimit.reset()
    yield


@pytest.fixture()
def client():
    from fastapi.testclient import TestClient
    from main import app

    with TestClient(app) as c:
        yield c


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def signed_init_data(tg_id: int, first_name: str, auth_date: int | None = None) -> str:
    """initData signed the way Telegram does it, with the test BOT_TOKEN."""
    user = json.dumps({"id": tg_id, "first_name": first_name}, separators=(",", ":"))
    fields = {"auth_date": str(auth_date or int(time.time())), "user": user}
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", os.environ["BOT_TOKEN"].encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(fields)


def login(client, tg_id: int, name: str = "Player") -> dict[str, str]:
    """Log in through the real endpoint; returns Authorization headers."""
    r = client.post("/api/auth/telegram", json={"init_data": signed_init_data(tg_id, name)})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def make_quiz(client, headers, n_questions: int = 3, title: str = "Test quiz") -> dict:
    """A quiz whose correct answer is always option 1."""
    questions = [
        {"text": f"Q{i + 1}?", "options": ["wrong", "right", "nope"], "correct_index": 1}
        for i in range(n_questions)
    ]
    r = client.post("/api/quizzes", json={"title": title, "questions": questions}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def answers_for(client, quiz_id: int, correct: int) -> list[dict]:
    """Answer payload with the first `correct` questions right, the rest wrong."""
    qs = client.get(f"/quizzes/{quiz_id}/questions").json()
    return [{"question_id": q["id"], "chosen": 1 if i < correct else 0} for i, q in enumerate(qs)]
