"""Telegram Mini App authentication and JWT helpers."""
import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

import config
import models
from database import get_db


class TelegramAuthError(Exception):
    pass


def verify_init_data(init_data: str) -> dict:
    """Validate a Telegram WebApp initData string and return the parsed user dict.

    Implements the algorithm from Telegram's docs:
      secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
      expected   = HMAC_SHA256(key=secret_key, msg=data_check_string)
    where data_check_string is every field except `hash`, sorted by key and
    joined with newlines. Raises TelegramAuthError on any failure.
    """
    if not config.BOT_TOKEN:
        raise TelegramAuthError("BOT_TOKEN is not configured")

    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise TelegramAuthError("missing hash")

    data_check_string = "\n".join(
        f"{k}={pairs[k]}" for k in sorted(pairs.keys())
    )
    secret_key = hmac.new(
        b"WebAppData", config.BOT_TOKEN.encode(), hashlib.sha256
    ).digest()
    expected_hash = hmac.new(
        secret_key, data_check_string.encode(), hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(expected_hash, received_hash):
        raise TelegramAuthError("bad signature")

    auth_date = int(pairs.get("auth_date", "0"))
    if auth_date and (time.time() - auth_date) > config.INIT_DATA_MAX_AGE:
        raise TelegramAuthError("initData expired")

    user_raw = pairs.get("user")
    if not user_raw:
        raise TelegramAuthError("missing user")
    return json.loads(user_raw)


def upsert_user(db: Session, tg_user: dict) -> models.User:
    """Find-or-create a User row from a Telegram user payload."""
    telegram_id = int(tg_user["id"])
    user = (
        db.query(models.User)
        .filter(models.User.telegram_id == telegram_id)
        .first()
    )
    if user is None:
        user = models.User(
            telegram_id=telegram_id,
            username=tg_user.get("username"),
            first_name=tg_user.get("first_name", ""),
        )
        db.add(user)
    else:
        # Keep profile fields fresh on each login.
        user.username = tg_user.get("username", user.username)
        user.first_name = tg_user.get("first_name", user.first_name)
    db.commit()
    db.refresh(user)
    return user


def create_jwt(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + timedelta(minutes=config.JWT_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, config.JWT_SECRET, algorithm=config.JWT_ALGORITHM)


def _user_from_token(token: str, db: Session) -> models.User | None:
    try:
        payload = jwt.decode(
            token, config.JWT_SECRET, algorithms=[config.JWT_ALGORITHM]
        )
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    return db.get(models.User, user_id)


def _extract_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1]
    return None


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> models.User:
    """Require a valid JWT; raise 401 otherwise."""
    token = _extract_token(authorization)
    user = _user_from_token(token, db) if token else None
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_current_user_optional(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> models.User | None:
    """Return the user if a valid JWT is present, else None (no error)."""
    token = _extract_token(authorization)
    return _user_from_token(token, db) if token else None
