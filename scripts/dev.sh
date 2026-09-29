#!/usr/bin/env bash
# Local dev launcher for the KZ Quiz Telegram Mini App.
#
# Starts: FastAPI backend (:8000), Vite frontend (:5173), a cloudflared
# tunnel to the frontend, then writes the tunnel's HTTPS URL into bot/.env
# and starts the grammY bot (which registers that URL as the Mini App).
#
# Because trycloudflare URLs change every run, this keeps everything in sync
# automatically — just run ./scripts/dev.sh and open your bot in Telegram.
#
# Requires: cloudflared (brew install cloudflared), backend/venv, bot/.env
# with a BOT_TOKEN. The database schema is migrated automatically on start.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
BOT="$ROOT/bot"
TUNNEL_LOG="$(mktemp)"

env_value() { grep -E "^$1=" "$2" 2>/dev/null | head -1 | cut -d= -f2- || true; }

# --- Preflight -------------------------------------------------------------
# Leftovers from a previous run cause confusing failures: Vite silently
# moving to another port (so the tunnel serves nothing) or two bots fighting
# over getUpdates (409 Conflict). Refuse to start instead.
for port in 8000 5173; do
  if pids_on_port="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null)" && [ -n "$pids_on_port" ]; then
    echo "✗ Port $port is already in use — probably left over from a previous run. Stop it with:"
    echo "    kill $(echo "$pids_on_port" | tr '\n' ' ')"
    exit 1
  fi
done
old_bot=""
for pid in $(pgrep -f 'tsx src/index.ts' 2>/dev/null || true); do
  # Only count processes running from this project's bot/ directory.
  cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
  [ "$cwd" = "$BOT" ] && old_bot="$old_bot $pid"
done
if [ -n "$old_bot" ]; then
  echo "✗ A bot from a previous run is still polling Telegram. Stop it with:"
  echo "    kill$old_bot"
  exit 1
fi
if ! command -v cloudflared >/dev/null; then
  echo "✗ cloudflared not found. Install it with: brew install cloudflared"
  exit 1
fi
if [ ! -f "$BOT/.env" ]; then cp "$BOT/.env.example" "$BOT/.env"; fi
BOT_TOKEN_VALUE="$(env_value BOT_TOKEN "$BOT/.env")"
if [ -z "$BOT_TOKEN_VALUE" ]; then
  echo "✗ BOT_TOKEN is empty in bot/.env. Get one from @BotFather."
  exit 1
fi
# The backend verifies Telegram logins with its own BOT_TOKEN; if it differs
# from the bot's, every login inside Telegram fails with "bad signature".
BACKEND_TOKEN_VALUE="$(env_value BOT_TOKEN "$BACKEND/.env")"
if [ "$BACKEND_TOKEN_VALUE" != "$BOT_TOKEN_VALUE" ]; then
  echo "⚠ backend/.env BOT_TOKEN doesn't match bot/.env — Telegram logins will fail"
  echo "  (or fall back to the fake Dev user). Copy the bot's token into backend/.env."
fi

# --- Processes ---------------------------------------------------------------
pids=()
cleanup() {
  trap - EXIT
  echo ""
  echo "Shutting down..."
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
  rm -f "$TUNNEL_LOG"
  echo "Note: the bot's Play button points at this run's tunnel, which is now gone."
  echo "      Run ./scripts/dev.sh again before opening the Mini App."
}
trap cleanup EXIT
trap 'exit 130' INT TERM

echo "→ Updating the database schema"
if ! ( cd "$BACKEND" && ./venv/bin/python migrate.py >/dev/null && ./venv/bin/python seed.py ); then
  echo "✗ Migration failed. Is PostgreSQL running? Did you install backend/requirements.txt?"
  exit 1
fi

# `exec` inside each subshell makes $! the real server process, so cleanup
# actually stops it (killing a wrapper subshell would orphan its child).
echo "→ Starting backend on :8000"
( cd "$BACKEND" && exec ./venv/bin/uvicorn main:app --port 8000 --log-level warning ) &
pids+=($!)

echo "→ Starting frontend on :5173"
( cd "$FRONTEND" && exec ./node_modules/.bin/vite --port 5173 --strictPort ) &
pids+=($!)

echo -n "→ Waiting for backend"
for _ in $(seq 1 20); do
  curl -sf -o /dev/null http://localhost:8000/quizzes && break
  echo -n "."
  sleep 1
done
echo ""
if ! curl -sf -o /dev/null http://localhost:8000/quizzes; then
  echo "✗ Backend didn't come up. Check the output above for errors."
  exit 1
fi
echo "✓ Backend is up"

echo "→ Starting cloudflared tunnel"
cloudflared tunnel --url http://localhost:5173 >"$TUNNEL_LOG" 2>&1 &
pids+=($!)

echo -n "→ Waiting for tunnel URL"
URL=""
for _ in $(seq 1 40); do
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -1 || true)"
  [ -n "$URL" ] && break
  echo -n "."
  sleep 1
done
echo ""
if [ -z "$URL" ]; then
  echo "✗ Could not get a tunnel URL. cloudflared said:"
  tail -20 "$TUNNEL_LOG"
  exit 1
fi
echo "✓ Tunnel: $URL"

# Write the URL into bot/.env.
if grep -q '^WEBAPP_URL=' "$BOT/.env"; then
  sed -i '' "s#^WEBAPP_URL=.*#WEBAPP_URL=$URL#" "$BOT/.env"
else
  echo "WEBAPP_URL=$URL" >>"$BOT/.env"
fi
echo "✓ Wrote WEBAPP_URL into bot/.env"

# Install bot deps on first run.
if [ ! -d "$BOT/node_modules" ]; then
  echo "→ Installing bot dependencies"
  ( cd "$BOT" && npm install )
fi

echo "→ Starting bot (open it in Telegram and tap Play / send /start)"
echo "──────────────────────────────────────────────────────────────"
( cd "$BOT" && exec node --env-file-if-exists=.env --import tsx src/index.ts ) &
pids+=($!)

wait
