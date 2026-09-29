"""Application configuration, loaded from environment / .env file."""
import os

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


def _int_set(name: str) -> frozenset[int]:
    raw = os.getenv(name, "")
    return frozenset(int(x) for x in raw.replace(" ", "").split(",") if x.isdigit())


# "production" turns on the safety checks at the bottom of this file.
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
PRODUCTION = APP_ENV == "production"

# Database
DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+psycopg2://postgres:password@localhost/quizapp"
)

# Telegram bot token from @BotFather. Required to verify real Mini App logins.
BOT_TOKEN = os.getenv("BOT_TOKEN", "")

# JWT signing
DEV_JWT_SECRET = "dev-insecure-secret-change-me"
JWT_SECRET = os.getenv("JWT_SECRET", DEV_JWT_SECRET)
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "10080"))  # 7 days

# How long a Telegram initData signature stays valid (seconds).
INIT_DATA_MAX_AGE = int(os.getenv("INIT_DATA_MAX_AGE", "86400"))  # 24h

# Dev mode: allow a fake login without a real Telegram signature so the app
# can be exercised in a plain browser before BotFather setup is finished.
# Automatically on when no BOT_TOKEN is configured.
DEV_MODE = _bool("DEV_MODE", default=not BOT_TOKEN)

# Frontend origin(s) allowed by CORS (only matters if the frontend is served
# from a different origin than the API; the default setup is same-origin).
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")

# Telegram user ids (numbers, comma-separated) allowed to moderate: delete
# any quiz and review reports. Find yours by messaging @userinfobot.
ADMIN_TELEGRAM_IDS = _int_set("ADMIN_TELEGRAM_IDS")

# Can anyone switch on Teacher mode themselves? Set to false so only admins
# can grant it (Profile → Moderation → Teachers).
TEACHER_MODE_OPEN = _bool("TEACHER_MODE_OPEN", default=True)

# Rate limiting (per client IP or user). Off in tests.
RATE_LIMITS = _bool("RATE_LIMITS", default=True)


def check_production() -> None:
    """Refuse to start a production server with development settings."""
    if not PRODUCTION:
        return
    problems = []
    if not BOT_TOKEN:
        problems.append("BOT_TOKEN is empty")
    if DEV_MODE:
        problems.append("DEV_MODE is on (anyone could log in as the Dev user)")
    if JWT_SECRET == DEV_JWT_SECRET or len(JWT_SECRET) < 32:
        problems.append("JWT_SECRET must be a random string of at least 32 characters")
    if ":password@" in DATABASE_URL:
        problems.append("DATABASE_URL still uses the default Postgres password")
    if problems:
        raise RuntimeError("Unsafe production config: " + "; ".join(problems))


check_production()
