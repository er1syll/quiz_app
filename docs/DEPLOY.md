# Deploying to a server

One Linux server runs everything with Docker Compose:

| Service  | What it does |
|----------|--------------|
| `web`    | Caddy: HTTPS (automatic, free), serves the built Mini App, forwards `/api`, `/quizzes` and `/ws` to the backend |
| `backend`| FastAPI, **one** process (live games live in its memory). Applies database migrations on every start |
| `db`     | PostgreSQL 16, data in a Docker volume |
| `bot`    | The Telegram bot (long polling), pointing its Play button at `https://<your domain>` |
| `backup` | Daily compressed database dump into `./backups`, keeps 14 days |

You need: a server (Ubuntu 24.04, 1 GB RAM is enough; e.g. Hetzner CX22 or a DigitalOcean $6 droplet), a domain or subdomain, and your bot token.

## 1. Point your domain at the server
At your domain registrar, add an **A record**: `quiz.example.com → <server IP>`.
Wait until `ping quiz.example.com` shows that IP (a few minutes, sometimes longer).

## 2. Install Docker (on the server)
```bash
ssh root@<server IP>
curl -fsSL https://get.docker.com | sh
```
Open the web ports if a firewall is on: `ufw allow 22,80,443/tcp && ufw allow 443/udp`.

## 3. Get the code onto the server
With the project on GitHub:
```bash
git clone https://github.com/<you>/kz_quiz.git && cd kz_quiz
```
(Private repo: create a GitHub personal access token and use it as the password, or copy the folder with `scp -r` / `rsync` without `node_modules`, `venv` and `.env` files.)

## 4. Create the settings
```bash
./scripts/setup-server.sh
```
It asks for the domain, the bot token (checked with Telegram), admin Telegram ids (get yours from [@userinfobot](https://t.me/userinfobot)) and whether anyone may turn on Teacher mode. It generates `JWT_SECRET` and the database password and writes `.env` (only readable by you). Nothing secret ever goes into git.

## 5. Start it
> **Stop the bot everywhere else first** (e.g. `./scripts/dev.sh` on your laptop). Two copies of the same bot fight over messages (`409 Conflict`). For local development, create a second test bot in @BotFather and use its token in `bot/.env` and `backend/.env`.

```bash
docker compose up -d --build
docker compose ps          # all services "running"/"healthy" after ~1 minute
docker compose logs -f     # Ctrl+C to stop watching
```
The first start builds the images (a few minutes), creates the tables, adds the starter *Kazakhstan History* quiz, and Caddy fetches the HTTPS certificate.

Check: open `https://quiz.example.com` in a browser (you'll see the app with a "sign in through Telegram" note — expected outside Telegram), then send `/start` to your bot in Telegram and tap **Play**.

The backend refuses to start with unsafe settings (default secret, dev login on, default database password), so a mistake shows up in `docker compose logs backend` instead of silently going live.

## 6. Optional: a clean Mini App link
In @BotFather: `/newapp` → pick your bot → Web App URL `https://quiz.example.com`. You get a link like `t.me/kz_quiz_bot/app` that opens the app directly.

## Updating
```bash
cd kz_quiz && git pull
docker compose up -d --build
```
Migrations run automatically. A restart ends any live game in progress, so update outside class time.

## Backups
A dump is written to `backups/quizapp-YYYY-MM-DD-HHMM.sql.gz` every day. Copy them off the server now and then (e.g. `scp root@<server IP>:kz_quiz/backups/* .`).

Restore one (this replaces the current data):
```bash
docker compose stop backend bot
docker compose exec -T db psql -U quiz -d postgres -c "DROP DATABASE quizapp WITH (FORCE)" -c "CREATE DATABASE quizapp OWNER quiz"
gunzip -c backups/quizapp-2026-10-01-0300.sql.gz | docker compose exec -T db psql -U quiz -d quizapp
docker compose start backend bot
```

## Moderation
Admins (the ids in `ADMIN_TELEGRAM_IDS`) see **Profile → Moderation**: reported quizzes (delete or dismiss), a Teachers list (grant or remove Teacher mode), and every quiz with a delete button. Players report a quiz with the flag button on its page. To add an admin later, edit `.env` and run `docker compose up -d`.

## Changing the database schema later
Edit `backend/models.py`, then generate a migration on your laptop:
```bash
cd backend && ./venv/bin/alembic revision --autogenerate -m "describe the change"
```
Review the new file in `backend/migrations/versions/`, run the tests, commit, and deploy — the server applies it on start.
