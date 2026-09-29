"""Application configuration, loaded from environment / .env file."""
import os

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


# Database
DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+psycopg2://postgres:password@localhost/quizapp"
)

# Telegram bot token from @BotFather. Required to verify real Mini App logins.
BOT_TOKEN = os.getenv("BOT_TOKEN", "")

# JWT signing
JWT_SECRET = os.getenv("JWT_SECRET", "dev-insecure-secret-change-me")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "10080"))  # 7 days

# How long a Telegram initData signature stays valid (seconds).
INIT_DATA_MAX_AGE = int(os.getenv("INIT_DATA_MAX_AGE", "86400"))  # 24h

# Dev mode: allow a fake login without a real Telegram signature so the app
# can be exercised in a plain browser before BotFather setup is finished.
# Automatically on when no BOT_TOKEN is configured.
DEV_MODE = _bool("DEV_MODE", default=not BOT_TOKEN)

# Frontend origin(s) allowed by CORS.
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
