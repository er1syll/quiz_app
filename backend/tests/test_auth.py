import time

import pytest

import config
from conftest import login, signed_init_data


def test_valid_telegram_login_creates_user(client):
    r = client.post("/api/auth/telegram", json={"init_data": signed_init_data(111, "Aru")})
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["first_name"] == "Aru"
    assert body["user"]["is_admin"] is False
    me = client.get("/api/users/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.json()["telegram_id"] == 111


def test_tampered_init_data_is_rejected(client):
    tampered = signed_init_data(111, "Aru").replace("Aru", "Evil")
    r = client.post("/api/auth/telegram", json={"init_data": tampered})
    assert r.status_code == 401


def test_expired_init_data_is_rejected(client):
    old = int(time.time()) - config.INIT_DATA_MAX_AGE - 60
    r = client.post("/api/auth/telegram", json={"init_data": signed_init_data(111, "Aru", auth_date=old)})
    assert r.status_code == 401


def test_login_without_telegram_is_refused_outside_dev_mode(client):
    assert client.post("/api/auth/telegram", json={}).status_code == 400


def test_bad_token_is_401(client):
    assert client.get("/api/users/me", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_admin_flag_comes_from_config(client):
    headers = login(client, 900, "Admin")  # 900 is in ADMIN_TELEGRAM_IDS (conftest)
    assert client.get("/api/users/me", headers=headers).json()["is_admin"] is True


@pytest.mark.parametrize(
    "overrides, problem",
    [
        ({"JWT_SECRET": config.DEV_JWT_SECRET}, "JWT_SECRET"),
        ({"JWT_SECRET": "short"}, "JWT_SECRET"),
        ({"DEV_MODE": True}, "DEV_MODE"),
        ({"BOT_TOKEN": ""}, "BOT_TOKEN"),
        ({"DATABASE_URL": "postgresql://postgres:password@db/quizapp"}, "Postgres password"),
    ],
)
def test_production_refuses_unsafe_config(monkeypatch, overrides, problem):
    monkeypatch.setattr(config, "PRODUCTION", True)
    monkeypatch.setattr(config, "DATABASE_URL", "postgresql://quiz:s3cret@db/quizapp")
    monkeypatch.setattr(config, "JWT_SECRET", "y" * 40)
    monkeypatch.setattr(config, "DEV_MODE", False)
    for key, value in overrides.items():
        monkeypatch.setattr(config, key, value)
    with pytest.raises(RuntimeError, match=problem):
        config.check_production()


def test_production_accepts_safe_config(monkeypatch):
    monkeypatch.setattr(config, "PRODUCTION", True)
    monkeypatch.setattr(config, "DATABASE_URL", "postgresql://quiz:s3cret@db/quizapp")
    monkeypatch.setattr(config, "JWT_SECRET", "y" * 40)
    monkeypatch.setattr(config, "DEV_MODE", False)
    config.check_production()  # no exception
