"""Live (classroom) games: in-memory game state + WebSocket broadcasting.

A teacher creates a game for a quiz and gets a short code (e.g. KZ82F).
Players connect to /ws/live-games/{code}; the host drives the game
(start → question → reveal → next … → finished) and everyone gets a fresh
state snapshot after every change.

State lives in this process, so run a single uvicorn worker. Results are
written to the DB (attempts, answers, XP, live_players) when a game ends.
"""
import asyncio
import logging
import random
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

from fastapi import WebSocket
from sqlalchemy.orm import Session

import models
from database import SessionLocal
from scoring import best_score, xp_for

log = logging.getLogger("live")

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I lookalikes
CODE_LENGTH = 5
QUESTION_SECONDS = 20
MAX_POINTS = 1000  # fast correct answer; slowest correct answer gets half
MAX_PLAYERS = 100
IDLE_TTL_SECONDS = 3 * 60 * 60  # drop games nobody has touched for 3h


@dataclass
class Member:
    """The authenticated user behind a socket (detached from the DB session)."""
    id: int
    name: str


@dataclass
class LiveQuestion:
    id: int
    text: str
    options: list[str]
    correct: int
    explanation: str | None


@dataclass
class Player:
    user_id: int
    name: str
    points: int = 0
    correct: int = 0
    # question index -> (chosen option, points earned for it)
    answers: dict[int, tuple[int, int]] = field(default_factory=dict)
    sockets: set[WebSocket] = field(default_factory=set)
    xp: int | None = None  # set once results are saved


class Game:
    def __init__(
        self, *, code: str, db_id: int, quiz_id: int, quiz_title: str,
        category: str | None, host: Member, questions: list[LiveQuestion],
    ):
        self.code = code
        self.db_id = db_id
        self.quiz_id = quiz_id
        self.quiz_title = quiz_title
        self.category = category
        self.host = host
        self.questions = questions
        self.status = "lobby"  # lobby | question | reveal | finished
        self.index = -1
        self.question_started = 0.0
        self.players: dict[int, Player] = {}
        self.host_sockets: set[WebSocket] = set()
        self.timer: asyncio.Task | None = None
        self.lock = asyncio.Lock()
        self.touched = time.monotonic()
        self.saved = False

    # -- views --------------------------------------------------------------
    @property
    def question(self) -> LiveQuestion | None:
        if self.status in ("question", "reveal") and 0 <= self.index < len(self.questions):
            return self.questions[self.index]
        return None

    def ranking(self) -> list[Player]:
        return sorted(self.players.values(), key=lambda p: (-p.points, p.name.lower()))

    def info(self) -> dict:
        return {
            "code": self.code,
            "quiz_id": self.quiz_id,
            "quiz_title": self.quiz_title,
            "status": self.status,
            "host_name": self.host.name,
            "player_count": len(self.players),
            "question_count": len(self.questions),
        }

    def snapshot(self, user_id: int) -> dict:
        """Full game state as seen by one user. Never leaks the correct
        answer (or points, which imply it) before the reveal."""
        ranking = self.ranking()
        q = self.question
        data: dict = {
            "type": "state",
            **self.info(),
            "is_host": user_id == self.host.id,
            "category": self.category,
            "question_index": self.index,
            "question_seconds": QUESTION_SECONDS,
            "players": [
                {
                    "id": p.user_id,
                    "name": p.name,
                    "points": p.points,
                    "correct": p.correct,
                    "connected": bool(p.sockets),
                    "answered": self.index in p.answers,
                }
                for p in ranking
            ],
        }
        if q is not None:
            data["question"] = {"text": q.text, "options": q.options}
            data["answered_count"] = sum(self.index in p.answers for p in self.players.values())
            if self.status == "question":
                left = self.question_started + QUESTION_SECONDS - time.monotonic()
                data["time_left_ms"] = max(0, int(left * 1000))
            else:
                counts = [0] * len(q.options)
                for p in self.players.values():
                    if self.index in p.answers:
                        counts[p.answers[self.index][0]] += 1
                data["reveal"] = {"correct": q.correct, "counts": counts, "explanation": q.explanation}

        me = self.players.get(user_id)
        if me is not None:
            mine = me.answers.get(self.index) if q is not None else None
            data["you"] = {
                "points": me.points,
                "correct": me.correct,
                "rank": ranking.index(me) + 1,
                "answer": mine[0] if mine else None,
                "last_points": mine[1] if mine and self.status == "reveal" else None,
                # None until the results are saved (then the XP actually awarded).
                "xp": me.xp if self.status == "finished" else None,
            }
        return data

    # -- connections ----------------------------------------------------------
    async def broadcast(self) -> None:
        targets = [(ws, self.host.id) for ws in self.host_sockets] + [
            (ws, p.user_id) for p in self.players.values() for ws in p.sockets
        ]

        async def send(ws: WebSocket, uid: int) -> None:
            try:
                await ws.send_json(self.snapshot(uid))
            except Exception:
                self._drop_socket(ws)

        await asyncio.gather(*(send(ws, uid) for ws, uid in targets))

    def _drop_socket(self, ws: WebSocket) -> None:
        self.host_sockets.discard(ws)
        for p in self.players.values():
            p.sockets.discard(ws)

    async def connect(self, ws: WebSocket, member: Member) -> str | None:
        """Register a socket. Returns an error message if the user can't join."""
        async with self.lock:
            self.touched = time.monotonic()
            if member.id == self.host.id:
                self.host_sockets.add(ws)
            else:
                player = self.players.get(member.id)
                if player is None:
                    if self.status == "finished":
                        return "This game has already finished."
                    if len(self.players) >= MAX_PLAYERS:
                        return "This game is full."
                    player = self.players[member.id] = Player(member.id, member.name)
                player.sockets.add(ws)
            await self.broadcast()
        return None

    async def disconnect(self, ws: WebSocket) -> None:
        async with self.lock:
            self._drop_socket(ws)
            # Don't keep everyone waiting on a player who left.
            if self.status == "question" and self._everyone_answered():
                self._reveal()
            await self.broadcast()

    # -- game flow ------------------------------------------------------------
    async def handle(self, member: Member, msg: dict) -> None:
        kind = msg.get("type")
        async with self.lock:
            self.touched = time.monotonic()
            if member.id == self.host.id:
                if kind == "start" and self.status == "lobby" and self.players:
                    self._start_question(0)
                elif kind == "reveal" and self.status == "question":
                    self._reveal()
                elif kind == "next" and self.status == "reveal":
                    if self.index + 1 < len(self.questions):
                        self._start_question(self.index + 1)
                    else:
                        self._finish()
                elif kind == "end" and self.status != "finished":
                    self._finish()
                else:
                    return
            elif kind == "answer":
                if not self._answer(member.id, msg.get("option")):
                    return
            else:
                return
            await self.broadcast()

    def _answer(self, user_id: int, option: object) -> bool:
        player = self.players.get(user_id)
        q = self.question
        if (
            self.status != "question" or player is None or q is None
            or self.index in player.answers
            or not isinstance(option, int) or not 0 <= option < len(q.options)
        ):
            return False
        points = 0
        if option == q.correct:
            elapsed = time.monotonic() - self.question_started
            speed = max(0.0, 1 - elapsed / QUESTION_SECONDS)
            points = round(MAX_POINTS / 2 + MAX_POINTS / 2 * speed)
            player.correct += 1
            player.points += points
        player.answers[self.index] = (option, points)
        if self._everyone_answered():
            self._reveal()
        return True

    def _everyone_answered(self) -> bool:
        online = [p for p in self.players.values() if p.sockets]
        return bool(online) and all(self.index in p.answers for p in online)

    def _start_question(self, index: int) -> None:
        self._cancel_timer()
        self.status = "question"
        self.index = index
        self.question_started = time.monotonic()
        self.timer = asyncio.create_task(self._time_up(index))

    async def _time_up(self, index: int) -> None:
        await asyncio.sleep(QUESTION_SECONDS)
        async with self.lock:
            if self.status == "question" and self.index == index:
                self._reveal()
                await self.broadcast()

    def _reveal(self) -> None:
        self._cancel_timer()
        self.status = "reveal"

    def _finish(self) -> None:
        self._cancel_timer()
        self.status = "finished"
        if not self.saved:
            self.saved = True
            _keep(asyncio.create_task(self._save_and_announce()))

    async def _save_and_announce(self) -> None:
        """Save results off the event loop, then tell players their XP."""
        awarded = await asyncio.to_thread(self._save_results)
        async with self.lock:
            for user_id, xp in awarded.items():
                if user_id in self.players:
                    self.players[user_id].xp = xp
            await self.broadcast()

    def _cancel_timer(self) -> None:
        if self.timer and self.timer is not asyncio.current_task():
            self.timer.cancel()
        self.timer = None

    # -- persistence ----------------------------------------------------------
    def _save_results(self) -> dict[int, int]:
        """Write attempts, per-question answers, XP and the final standings.
        Returns the XP awarded per user id."""
        shown = min(self.index + 1, len(self.questions))  # questions actually played
        awarded: dict[int, int] = {}
        db = SessionLocal()
        try:
            row = db.get(models.LiveGame, self.db_id)
            if row is None:  # quiz was deleted mid-game
                return awarded
            row.status = "finished"
            row.finished_at = datetime.now(timezone.utc)
            row.question_count = shown  # the host may have ended early
            for p in self.ranking():
                db.add(models.LivePlayer(
                    game_id=row.id, user_id=p.user_id, name=p.name,
                    points=p.points, correct=p.correct,
                ))
                if not p.answers or shown == 0:
                    awarded[p.user_id] = 0
                    continue  # joined but never answered: no attempt, no XP
                best_before = best_score(db, p.user_id, self.quiz_id)
                attempt = models.Attempt(
                    quiz_id=self.quiz_id, user_id=p.user_id, score=p.correct, total=shown,
                )
                db.add(attempt)
                db.flush()
                for i, q in enumerate(self.questions[:shown]):
                    chosen = p.answers[i][0] if i in p.answers else None
                    db.add(models.Answer(
                        attempt_id=attempt.id, question_id=q.id,
                        chosen=chosen, is_correct=chosen == q.correct,
                    ))
                user = db.get(models.User, p.user_id)
                if user is not None:
                    awarded[p.user_id] = xp_for(p.correct, best_before)
                    user.xp = (user.xp or 0) + awarded[p.user_id]
            db.commit()
        except Exception:
            db.rollback()
            awarded = {}
            log.exception("Failed to save results for live game %s", self.code)
        finally:
            db.close()
        return awarded


# ----------------------------------------------------------------------------
# Registry
# ----------------------------------------------------------------------------
games: dict[str, Game] = {}

# The event loop only holds weak references to tasks; keep fire-and-forget
# tasks alive until they finish.
_background: set[asyncio.Task] = set()


def _keep(task: asyncio.Task) -> None:
    _background.add(task)
    task.add_done_callback(_background.discard)


def _new_code() -> str:
    while True:
        code = "".join(random.choices(CODE_ALPHABET, k=CODE_LENGTH))
        if code not in games:
            return code


def _cleanup() -> None:
    """Forget games nobody is connected to and nobody has touched in a while."""
    now = time.monotonic()
    for code, g in list(games.items()):
        idle = not g.host_sockets and not any(p.sockets for p in g.players.values())
        if idle and now - g.touched > IDLE_TTL_SECONDS:
            del games[code]


def create_game(
    db: Session, quiz: models.Quiz, questions: list[models.Question], host: models.User,
) -> Game:
    _cleanup()
    code = _new_code()
    row = models.LiveGame(
        code=code, quiz_id=quiz.id, host_id=host.id, question_count=len(questions),
    )
    db.add(row)
    db.commit()
    game = Game(
        code=code,
        db_id=row.id,
        quiz_id=quiz.id,
        quiz_title=quiz.title,
        category=quiz.category,
        host=Member(host.id, display_name(host)),
        questions=[
            LiveQuestion(q.id, q.text, list(q.options), q.correct_index, q.explanation)
            for q in questions
        ],
    )
    games[code] = game
    return game


def display_name(user: models.User) -> str:
    return user.first_name or (f"@{user.username}" if user.username else "Player")
