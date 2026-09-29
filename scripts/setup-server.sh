#!/usr/bin/env bash
# One-time setup on the server: writes .env for docker compose with strong
# random secrets. Run from the project folder:
#
#   ./scripts/setup-server.sh
#
# Then start everything with:  docker compose up -d --build
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env"

if [ -f "$ENV_FILE" ] && [ "${1:-}" != "--force" ]; then
  echo "✗ $ENV_FILE already exists. It holds your secrets, so it is not overwritten."
  echo "  Edit it by hand, or run with --force to start over (existing logins stop working)."
  exit 1
fi
for cmd in docker openssl curl; do
  command -v "$cmd" >/dev/null || { echo "✗ '$cmd' is not installed (see docs/DEPLOY.md)."; exit 1; }
done
docker compose version >/dev/null 2>&1 || { echo "✗ 'docker compose' is not available (see docs/DEPLOY.md)."; exit 1; }

read -rp "Domain for the app (e.g. quiz.example.com): " DOMAIN
DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
[ -n "$DOMAIN" ] || { echo "✗ A domain is required (Telegram needs HTTPS)."; exit 1; }

read -rsp "Bot token from @BotFather (input hidden): " BOT_TOKEN; echo
[ -n "$BOT_TOKEN" ] || { echo "✗ A bot token is required."; exit 1; }

echo -n "→ Checking the token with Telegram... "
ME="$(curl -fsS "https://api.telegram.org/bot${BOT_TOKEN}/getMe" || true)"
BOT_USERNAME="$(printf '%s' "$ME" | sed -n 's/.*"username":"\([^"]*\)".*/\1/p')"
if [ -z "$BOT_USERNAME" ]; then
  echo "failed."
  echo "✗ Telegram rejected that token. Copy it again from @BotFather."
  exit 1
fi
echo "ok, @$BOT_USERNAME"

echo "Admins can delete any quiz and review reports. Get your numeric Telegram id"
echo "from @userinfobot. Several ids: separate with commas. Leave empty for none."
read -rp "Admin Telegram id(s): " ADMIN_TELEGRAM_IDS
ADMIN_TELEGRAM_IDS="$(printf '%s' "$ADMIN_TELEGRAM_IDS" | tr -d ' ')"

read -rp "Let anyone switch on Teacher mode? [Y/n]: " OPEN
case "${OPEN:-y}" in [nN]*) TEACHER_MODE_OPEN=false ;; *) TEACHER_MODE_OPEN=true ;; esac

umask 077
cat >"$ENV_FILE" <<EOF
# Created by scripts/setup-server.sh on $(date -u +%F). Keep this file private.
DOMAIN=$DOMAIN
BOT_TOKEN=$BOT_TOKEN
BOT_USERNAME=$BOT_USERNAME
ADMIN_TELEGRAM_IDS=$ADMIN_TELEGRAM_IDS
TEACHER_MODE_OPEN=$TEACHER_MODE_OPEN

# Random secrets (hex, so they are safe inside URLs). Changing JWT_SECRET
# logs everyone out; changing POSTGRES_PASSWORD after the first start
# requires changing it inside Postgres too.
JWT_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 24)

BACKUP_KEEP_DAYS=14
EOF
mkdir -p "$ROOT/backups"

echo "✓ Wrote $ENV_FILE (readable only by you)."
echo ""
echo "Next:"
echo "  1. Make sure $DOMAIN points to this server's IP (DNS A record)."
echo "  2. Stop any other copy of this bot (e.g. ./scripts/dev.sh on your laptop)."
echo "  3. docker compose up -d --build"
echo "  4. Open @$BOT_USERNAME in Telegram and send /start"
