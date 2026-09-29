# KZ Quiz

A Telegram Mini App for quizzes about Kazakhstan: solo play with XP and a
leaderboard, user-made quizzes, and live classroom games where a teacher
hosts and students join with a code.

| Folder      | What |
|-------------|------|
| `frontend/` | React + Vite + Tailwind Mini App |
| `backend/`  | FastAPI + PostgreSQL (SQLAlchemy, Alembic migrations), live games over WebSocket |
| `bot/`      | grammY Telegram bot (opens the Mini App, handles invite links) |
| `deploy/`, `docker-compose.yml` | Production setup: Caddy (HTTPS) + backend + Postgres + bot + backups |
| `docs/`     | Running locally, deploying, API endpoints, roadmap |

## Run locally
See [docs/RUNNING.md](docs/RUNNING.md). Short version:
```bash
./scripts/dev.sh
```
starts the backend, frontend, an HTTPS tunnel and the bot, then open your bot in Telegram.

## Tests
```bash
cd backend && ./venv/bin/pip install -r requirements-dev.txt && ./venv/bin/python -m pytest
```
They use a separate `quizapp_test` database. GitHub Actions runs them, plus the frontend and bot type checks, on every push.

## Deploy
See [docs/DEPLOY.md](docs/DEPLOY.md): one small server, a domain, `./scripts/setup-server.sh`, then `docker compose up -d --build`.
