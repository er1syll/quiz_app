# Running Locally (Telegram Mini App dev)

Everything is wired for **single-origin local dev**: the Vite dev server
proxies `/api` and `/quizzes` to the backend, and one cloudflared tunnel
exposes it all over HTTPS so Telegram can load the Mini App.

## One-time setup
1. **Backend deps** (already installed in `backend/venv`):
   ```bash
   cd backend && ./venv/bin/pip install -r requirements.txt -r requirements-dev.txt
   ```
2. **Database**: create an empty `quizapp` database in Postgres. `dev.sh` then
   applies the migrations (`migrate.py`) and adds the starter quiz (`seed.py`)
   on every start; both are safe to re-run. To wipe local data and start over:
   `cd backend && ./venv/bin/python seed.py --reset` (refused in production).
3. **cloudflared** (tunnel tool):
   ```bash
   brew install cloudflared
   ```
4. **Bot token** — already in `bot/.env` (`BOT_TOKEN`). Get it from @BotFather.

## Start everything (one command)
```bash
./scripts/dev.sh
```
This starts the backend (:8000), frontend (:5173), a cloudflared tunnel, writes
the tunnel's HTTPS URL into `bot/.env` as `WEBAPP_URL`, then starts the bot
(which registers that URL as the Mini App). Open your bot in Telegram and tap
**Play** (or send `/start`). Press Ctrl+C to stop all of it.

> **The Mini App only works while `dev.sh` is running.** trycloudflare URLs
> change every run and die when you stop the script. `dev.sh` re-points the
> menu button and `/start` at the new tunnel each time, but Play buttons in
> *old* chat messages keep the dead URL — send `/play` for a fresh one. A
> stable URL needs a real deployment (see Week 6 below).

`dev.sh` refuses to start if ports 8000/5173 are busy or a bot from a previous
run is still polling (it prints the `kill` command to fix it), and warns if
`backend/.env` and `bot/.env` have different `BOT_TOKEN`s — in that case every
login inside Telegram fails with "bad signature".

## Sharing quizzes
Share buttons send `t.me/<bot>?start=quiz_<id>`. The bot answers
`/start quiz_<id>` with a button that opens the Mini App at `?quiz=<id>`,
which jumps straight to that quiz. Set `VITE_BOT_USERNAME` in `frontend/.env`
(no `@`) for this to work.

## Live games (Week 5)
Turn on **Teacher mode** in Profile, open the **Classroom** tab and tap **Host**
on a quiz to get a code like `KZ82F`. Players enter it under **Join a live game**
on the home screen, or tap the invite link (`t.me/<bot>?start=live_<code>`).

Running games live in the backend's memory: run **one** uvicorn worker (the
default), and note that restarting the backend ends any game in progress.
Results are saved to the database when a game finishes. WebSockets go through
the same `/ws` Vite proxy and cloudflared tunnel as the rest of the app.

## Test in a plain browser (no Telegram needed)
Run the backend with dev login on, plus the frontend, and open
`http://localhost:5173`:
```bash
cd backend && DEV_MODE=true ./venv/bin/uvicorn main:app --port 8000 --reload
```
**DEV_MODE** logs you in as a fake "Dev" user so you can exercise login, XP,
profile, and quiz creation without Telegram. It is on automatically only when
`backend/.env` has no `BOT_TOKEN`; once the token is set (needed for real
Telegram logins) you must pass `DEV_MODE=true` yourself. Never enable it on a
public deployment — anyone could log in as the Dev user.

## Ports & files
- Backend: `http://localhost:8000` (config in `backend/.env`)
- Frontend: `http://localhost:5173` (proxy + allowed hosts in `vite.config.ts`)
- Frontend API base: `frontend/.env` `VITE_API_URL=` (empty = same-origin proxy)
- Share links: `frontend/.env` `VITE_BOT_USERNAME=` (bot username, no `@`)
- Bot: `bot/.env` (`BOT_TOKEN`, `WEBAPP_URL`)

## Week 6: real deployment (later)
Replace the tunnel with a hosted frontend (Vercel/Netlify/Cloudflare Pages) and
a hosted backend; set `WEBAPP_URL` to the stable frontend URL, point
`VITE_API_URL` at the backend, and add that origin to `CORS_ORIGINS` in
`backend/.env`. Also set a strong `JWT_SECRET` and a real `BOT_TOKEN` so
DEV_MODE turns off.
```
