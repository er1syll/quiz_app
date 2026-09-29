# Week 3 Implementation Plan — Telegram Integration

Concrete, file-by-file plan for turning the quiz into a real Telegram Mini App.
Grounded in the current code (integer-keyed models, no User model yet).

## Starting reality
- **No User model exists yet** — Week 3 is where users appear for the first time. Auth, XP, and "created by" all hang off this.
- **Docs vs. code diverge.** `docs/db_scheme.md` specifies UUID keys + `/api` prefix; `backend/models.py` uses integer keys and bare paths. This plan **keeps integer PKs** and adds users pragmatically — no big refactor.
- **`correct_index` is currently sent to the frontend** (`api.ts` reads it, scoring happens client-side in `App.tsx`). That is the cheating hole `docs/end_points.md` calls out. Auth makes server-side scoring possible — optional in Week 3.

## Decisions (defaults chosen)
| Question | Default | Why |
|---|---|---|
| ID types | Keep **Integer** PKs everywhere | Plan-first, not docs-alignment. Avoids churning Quiz/Question/Attempt. |
| Migrations | Introduce **Alembic** | Adding `users` + FKs to live tables. (Quick dev alt: drop DB + `create_all` + reseed.) |
| JWT lib | **PyJWT** + **pydantic-settings** | Minimal, standard. |
| API prefix | New auth/user routes under **`/api`**, leave existing quiz routes as-is | Avoids breaking `api.ts` mid-week; full `/api` migration is a Week 4 cleanup. |
| Frontend SDK | **`@telegram-apps/sdk`** | Maintained; works with React 19 + Vite. |
| XP rule | **+10 XP per correct answer**, awarded on attempt submit | Simple, tweakable. |

---

## Phase 0 — BotFather (manual, owner-only)
Message **@BotFather** in Telegram:
1. `/newbot` → name + username → **copy the bot token**.
2. `/newapp` (or `/setmenubutton`) → attach a Web App URL. For local dev use an HTTPS tunnel URL (ngrok/cloudflared) pointing at Vite `:5173`.

Mini Apps require **HTTPS**, so a tunnel is needed for testing. Put the bot token in `backend/.env`.

## Phase 1 — Backend: User model + migration
_Checklist: "Track user profiles and XP in DB"_
- **`backend/models.py`** — add `User` (`id` Integer PK, `telegram_id` BigInteger unique indexed, `username` nullable, `first_name`, `xp` default 0, `created_at`). Add `user_id` FK (nullable) to `Attempt`.
- **`backend/database.py`** — read connection string from env (currently hardcoded `postgres:password@localhost`).
- **Alembic** — `alembic init`; one migration creating `users` + `attempts.user_id`. (Or drop/reseed shortcut.)

## Phase 2 — Backend: Telegram auth + JWT
_Checklist: "Implement Telegram authentication in FastAPI"_
- **`backend/config.py`** (new) — `Settings` via pydantic-settings: `BOT_TOKEN`, `JWT_SECRET`, `JWT_EXPIRE_MINUTES`.
- **`backend/auth.py`** (new):
  - `verify_init_data(init_data)` — official algorithm: parse query string, extract `hash`, build `data_check_string`, `secret = HMAC_SHA256(key="WebAppData", msg=BOT_TOKEN)`, then `HMAC_SHA256(key=secret, msg=data_check_string)`, constant-time compare. Reject stale `auth_date`.
  - `create_jwt(user_id)` / `get_current_user` dependency (reads `Authorization: Bearer`).
- **`backend/main.py`**:
  - `POST /api/auth/telegram` — `{ init_data }` → verify → upsert `User` by `telegram_id` → return `{ token, user }`.
  - `GET /api/users/me` — returns profile + XP.
  - Update `POST /quizzes/{id}/attempts` to set `user_id` and `user.xp += 10 * score`.

## Phase 3 — grammY bot
_Checklist: "Setup grammY bot project"_
- **`bot/`** (new Node project) — `grammy`, `tsx`/`typescript`, `.env` with `BOT_TOKEN`.
- **`bot/src/index.ts`** — `/start` handler replies with an inline keyboard button (`web_app: { url }`) to launch the quiz. Long polling in dev.

## Phase 4 — React Mini App init + auth wiring
_Checklist: "Implement Telegram Mini App initialization in React"_
- **`frontend/package.json`** — add `@telegram-apps/sdk`.
- **`frontend/src/telegram.ts`** (new) — init SDK, `ready()`/`expand()`, expose `initDataRaw`. Plain-browser fallback for local dev.
- **`frontend/src/api.ts`** — add `authenticateTelegram(initData)` → `POST /api/auth/telegram`, store JWT (module var + `localStorage`), attach `Authorization` header to attempt submit.
- **`frontend/src/App.tsx`** — on mount: init Telegram → authenticate → load quiz. Add auth/loading state.
- _(Optional)_ move scoring server-side, stop sending `correct_index`.

## Phase 5 — Run & verify (HTTPS)
Tunnel Vite `:5173` via cloudflared/ngrok, set URL in BotFather, open Mini App from `/start`, confirm: init → `/api/auth/telegram` returns JWT → play quiz → XP increments → `GET /api/users/me` reflects it.

---

## Week 4 preview (builds on this)
Add `creator_id` FK to `Quiz`; build `POST /api/quizzes`, `POST /api/quizzes/{id}/questions` (auth-guarded), `GET /api/users/me/quizzes`; "Create Quiz" frontend flow + profile screen. Natural point for the full `/api`-prefix cleanup and `description`/`category`/`explanation` fields.

## Scope estimate
~5 backend files (`models`, `database`, `config`, `auth`, `main`) + Alembic, a new `bot/` project, ~4 frontend files.
