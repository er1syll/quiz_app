import asyncio
import json
from datetime import datetime
from typing import Literal

from fastapi import (
    FastAPI, Depends, HTTPException, Request, WebSocket, WebSocketDisconnect, status,
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, computed_field
from sqlalchemy import distinct, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import config
import live
import models
import ratelimit
from database import SessionLocal, get_db
from scoring import best_score, xp_for
from auth import (
    TelegramAuthError,
    verify_init_data,
    upsert_user,
    create_jwt,
    get_current_user,
    get_current_user_optional,
    user_from_token,
)

# The schema is managed by Alembic: run `python migrate.py` before starting.
app = FastAPI(title="KZ Quiz API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Fallback identity used only when DEV_MODE is on (no BOT_TOKEN configured),
# so the app can be exercised in a plain browser before BotFather setup.
DEV_USER = {"id": 999000001, "first_name": "Dev", "username": "dev_user"}


# --------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------
class TelegramAuthIn(BaseModel):
    init_data: str | None = None


class UserOut(BaseModel):
    id: int
    telegram_id: int
    username: str | None
    first_name: str
    role: str
    xp: int

    model_config = {"from_attributes": True}

    @computed_field
    @property
    def is_admin(self) -> bool:
        return self.telegram_id in config.ADMIN_TELEGRAM_IDS

    @computed_field
    @property
    def can_enable_teacher(self) -> bool:
        """Whether the Teacher mode switch works for this user."""
        return config.TEACHER_MODE_OPEN or self.is_admin


class AuthOut(BaseModel):
    token: str
    user: UserOut


class QuestionOut(BaseModel):
    id: int
    quiz_id: int
    text: str
    options: list[str]
    correct_index: int
    explanation: str | None = None
    order: int

    model_config = {"from_attributes": True}


class QuizOut(BaseModel):
    id: int
    creator_id: int | None
    title: str
    description: str | None
    category: str | None
    question_count: int = 0
    creator_name: str | None = None

    model_config = {"from_attributes": True}


class LeaderOut(BaseModel):
    id: int
    first_name: str
    username: str | None
    xp: int
    rank: int


class LeaderboardOut(BaseModel):
    top: list[LeaderOut]
    me: LeaderOut | None


class QuestionIn(BaseModel):
    text: str
    options: list[str] = Field(min_length=2)
    correct_index: int = Field(ge=0)
    explanation: str | None = None
    order: int = 0


class QuizIn(BaseModel):
    title: str = Field(min_length=1)
    description: str | None = None
    category: str | None = None
    # Optional: create the quiz together with its questions in one request.
    questions: list[QuestionIn] = []


class QuizUpdateIn(BaseModel):
    title: str | None = None
    description: str | None = None
    category: str | None = None


class AnswerIn(BaseModel):
    question_id: int
    chosen: int | None = None


class AttemptIn(BaseModel):
    # The server scores the attempt from these; clients can't claim a score.
    answers: list[AnswerIn]


class RoleIn(BaseModel):
    role: Literal["student", "teacher"]


class ReportIn(BaseModel):
    reason: str = Field(default="Inappropriate content", min_length=1, max_length=200)


class ReportedQuizOut(BaseModel):
    quiz: "QuizOut"
    reports: int
    reasons: list[str]
    last_reported: datetime


class MyStatsOut(BaseModel):
    played: int
    answered: int
    correct: int
    accuracy: float | None
    created: int
    live_played: int
    rank: int


class OptionStat(BaseModel):
    text: str
    count: int
    correct: bool


class QuestionStat(BaseModel):
    id: int
    text: str
    answered: int
    correct_rate: float | None
    options: list[OptionStat]


class QuizStatsOut(BaseModel):
    quiz: QuizOut
    attempts: int
    players: int
    avg_pct: float | None
    questions: list[QuestionStat]


class LiveCreateIn(BaseModel):
    quiz_id: int


class LiveInfoOut(BaseModel):
    code: str
    quiz_id: int
    quiz_title: str
    status: str
    host_name: str
    player_count: int
    question_count: int


class LivePlayerOut(BaseModel):
    name: str
    points: int
    correct: int

    model_config = {"from_attributes": True}


class HostedGameOut(BaseModel):
    id: int
    code: str
    quiz_id: int
    quiz_title: str
    status: str
    created_at: datetime
    question_count: int
    players: list[LivePlayerOut]


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def _is_admin(user: models.User) -> bool:
    return user.telegram_id in config.ADMIN_TELEGRAM_IDS


def require_admin(user: models.User = Depends(get_current_user)) -> models.User:
    if not _is_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


def _get_owned_quiz(
    quiz_id: int, user: models.User, db: Session, allow_admin: bool = False,
) -> models.Quiz:
    quiz = db.get(models.Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    if quiz.creator_id != user.id and not (allow_admin and _is_admin(user)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your quiz")
    return quiz




def _quizzes_out(quizzes: list[models.Quiz], db: Session) -> list[QuizOut]:
    """Attach question counts and creator names (two queries, no N+1)."""
    ids = [q.id for q in quizzes]
    creator_ids = {q.creator_id for q in quizzes if q.creator_id is not None}
    counts: dict[int, int] = {}
    names: dict[int, str] = {}
    if ids:
        counts = dict(
            db.query(models.Question.quiz_id, func.count(models.Question.id))
            .filter(models.Question.quiz_id.in_(ids))
            .group_by(models.Question.quiz_id)
            .all()
        )
    if creator_ids:
        names = dict(
            db.query(models.User.id, models.User.first_name)
            .filter(models.User.id.in_(creator_ids))
            .all()
        )
    return [
        QuizOut.model_validate(q).model_copy(
            update={
                "question_count": counts.get(q.id, 0),
                "creator_name": names.get(q.creator_id),
            }
        )
        for q in quizzes
    ]


def _validate_question(q: QuestionIn) -> None:
    if q.correct_index >= len(q.options):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "correct_index out of range for options",
        )


# --------------------------------------------------------------------------
# Auth (Week 3)
# --------------------------------------------------------------------------
@app.post("/api/auth/telegram", response_model=AuthOut)
def auth_telegram(data: TelegramAuthIn, request: Request, db: Session = Depends(get_db)):
    # Generous: a whole class behind one school IP opens the app at once.
    ratelimit.hit(f"auth:{ratelimit.client_ip(request)}", 300, 600)
    tg_user: dict | None = None
    if data.init_data:
        try:
            tg_user = verify_init_data(data.init_data)
        except TelegramAuthError as e:
            if not config.DEV_MODE:
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(e))

    if tg_user is None:
        if config.DEV_MODE:
            tg_user = DEV_USER
        else:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "init_data required"
            )

    user = upsert_user(db, tg_user)
    return AuthOut(token=create_jwt(user.id), user=UserOut.model_validate(user))


@app.get("/api/users/me", response_model=UserOut)
def get_me(user: models.User = Depends(get_current_user)):
    return user


@app.put("/api/users/me", response_model=UserOut)
def update_me(
    data: RoleIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ratelimit.hit(f"role:{user.id}", 20, 3600)
    if data.role == "teacher" and not config.TEACHER_MODE_OPEN and not _is_admin(user):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Ask an admin to turn on Teacher mode for you.",
        )
    user.role = data.role
    db.commit()
    db.refresh(user)
    return user


@app.get("/api/users/me/stats", response_model=MyStatsOut)
def my_stats(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    played, correct, answered = db.query(
        func.count(models.Attempt.id),
        func.coalesce(func.sum(models.Attempt.score), 0),
        func.coalesce(func.sum(models.Attempt.total), 0),
    ).filter(models.Attempt.user_id == user.id).one()
    created = db.query(func.count(models.Quiz.id)).filter(
        models.Quiz.creator_id == user.id
    ).scalar()
    live_played = db.query(func.count(models.LivePlayer.id)).filter(
        models.LivePlayer.user_id == user.id
    ).scalar()
    ahead = db.query(func.count(models.User.id)).filter(
        models.User.xp > user.xp
    ).scalar()
    return MyStatsOut(
        played=played, answered=answered, correct=correct,
        accuracy=correct / answered if answered else None,
        created=created, live_played=live_played, rank=ahead + 1,
    )


@app.get("/api/users/me/live-games", response_model=list[HostedGameOut])
def my_live_games(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(models.LiveGame, models.Quiz.title)
        .join(models.Quiz, models.Quiz.id == models.LiveGame.quiz_id)
        .filter(models.LiveGame.host_id == user.id)
        .order_by(models.LiveGame.id.desc())
        .limit(20)
        .all()
    )
    out = []
    for g, title in rows:
        running = live.games.get(g.code)
        state = running.status if running and running.db_id == g.id else g.status
        # An unfinished game that's no longer in memory (server restarted).
        if state != "finished" and not (running and running.db_id == g.id):
            state = "abandoned"
        out.append(HostedGameOut(
            id=g.id, code=g.code, quiz_id=g.quiz_id, quiz_title=title,
            status=state, created_at=g.created_at, question_count=g.question_count,
            players=[LivePlayerOut.model_validate(p) for p in g.players],
        ))
    return out


@app.get("/api/users/me/quizzes", response_model=list[QuizOut])
def my_quizzes(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quizzes = (
        db.query(models.Quiz)
        .filter(models.Quiz.creator_id == user.id)
        .order_by(models.Quiz.id.desc())
        .all()
    )
    return _quizzes_out(quizzes, db)


@app.get("/api/leaderboard", response_model=LeaderboardOut)
def leaderboard(
    limit: int = 50,
    db: Session = Depends(get_db),
    user: models.User | None = Depends(get_current_user_optional),
):
    limit = max(1, min(limit, 100))
    rows = (
        db.query(models.User)
        .filter(models.User.xp > 0)
        .order_by(models.User.xp.desc(), models.User.id)
        .limit(limit)
        .all()
    )
    top: list[LeaderOut] = []
    for i, u in enumerate(rows):
        # Competition ranking: ties share a rank (1, 2, 2, 4).
        rank = top[-1].rank if top and top[-1].xp == u.xp else i + 1
        top.append(
            LeaderOut(
                id=u.id, first_name=u.first_name, username=u.username,
                xp=u.xp, rank=rank,
            )
        )

    me = None
    if user is not None:
        ahead = db.query(func.count(models.User.id)).filter(
            models.User.xp > user.xp
        ).scalar()
        me = LeaderOut(
            id=user.id, first_name=user.first_name, username=user.username,
            xp=user.xp, rank=ahead + 1,
        )
    return LeaderboardOut(top=top, me=me)


# --------------------------------------------------------------------------
# Quizzes: playing
# --------------------------------------------------------------------------
@app.get("/quizzes", response_model=list[QuizOut])
def list_quizzes(db: Session = Depends(get_db)):
    return _quizzes_out(db.query(models.Quiz).order_by(models.Quiz.id).all(), db)


@app.get("/quizzes/{quiz_id}/questions", response_model=list[QuestionOut])
def get_questions(quiz_id: int, db: Session = Depends(get_db)):
    return _ordered_questions(quiz_id, db)


def _ordered_questions(quiz_id: int, db: Session) -> list[models.Question]:
    # `order` can tie (e.g. every question left at 0), so break ties by id
    # to keep the order stable between requests.
    return (
        db.query(models.Question)
        .filter_by(quiz_id=quiz_id)
        .order_by(models.Question.order, models.Question.id)
        .all()
    )


@app.post("/quizzes/{quiz_id}/attempts")
def create_attempt(
    quiz_id: int,
    data: AttemptIn,
    db: Session = Depends(get_db),
    user: models.User | None = Depends(get_current_user_optional),
):
    if db.get(models.Quiz, quiz_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    if user is not None:
        ratelimit.hit(f"attempt:{user.id}", 120, 3600)
    questions = {q.id: q for q in _ordered_questions(quiz_id, db)}
    chosen: dict[int, int | None] = {}
    for a in data.answers:
        if a.question_id in questions:
            chosen.setdefault(a.question_id, a.chosen)
    score = sum(
        1 for qid, c in chosen.items() if c == questions[qid].correct_index
    )

    best_before = best_score(db, user.id, quiz_id) if user else 0
    attempt = models.Attempt(
        quiz_id=quiz_id,
        score=score,
        total=len(questions),
        user_id=user.id if user else None,
    )
    db.add(attempt)
    db.flush()
    for qid, q in questions.items():
        c = chosen.get(qid)
        db.add(models.Answer(
            attempt_id=attempt.id, question_id=qid,
            chosen=c, is_correct=c == q.correct_index,
        ))

    xp_awarded = 0
    if user is not None:
        xp_awarded = xp_for(score, best_before)
        user.xp = (user.xp or 0) + xp_awarded

    db.commit()
    db.refresh(attempt)
    return {
        "id": attempt.id,
        "score": attempt.score,
        "total": attempt.total,
        "xp_awarded": xp_awarded,
        "best_before": best_before,
        "xp_total": user.xp if user else None,
    }


# --------------------------------------------------------------------------
# Quiz management: creation (Week 4)
# --------------------------------------------------------------------------
@app.post("/api/quizzes", response_model=QuizOut, status_code=201)
def create_quiz(
    data: QuizIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ratelimit.hit(f"create-quiz:{user.id}", 20, 3600)
    quiz = models.Quiz(
        creator_id=user.id,
        title=data.title,
        description=data.description,
        category=data.category,
    )
    db.add(quiz)
    db.flush()  # assign quiz.id before adding questions

    for i, q in enumerate(data.questions):
        _validate_question(q)
        db.add(
            models.Question(
                quiz_id=quiz.id,
                text=q.text,
                options=q.options,
                correct_index=q.correct_index,
                explanation=q.explanation,
                order=q.order or i,
            )
        )

    db.commit()
    db.refresh(quiz)
    return _quizzes_out([quiz], db)[0]


@app.put("/api/quizzes/{quiz_id}", response_model=QuizOut)
def update_quiz(
    quiz_id: int,
    data: QuizUpdateIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = _get_owned_quiz(quiz_id, user, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(quiz, field, value)
    db.commit()
    db.refresh(quiz)
    return _quizzes_out([quiz], db)[0]


@app.delete("/api/quizzes/{quiz_id}", status_code=204)
def delete_quiz(
    quiz_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Owners, and admins (moderation).
    quiz = _get_owned_quiz(quiz_id, user, db, allow_admin=True)
    # Attempts reference the quiz (FK), so they go too; XP already earned stays.
    db.query(models.Attempt).filter(models.Attempt.quiz_id == quiz_id).delete()
    db.delete(quiz)
    db.commit()


@app.post(
    "/api/quizzes/{quiz_id}/questions",
    response_model=QuestionOut,
    status_code=201,
)
def add_question(
    quiz_id: int,
    data: QuestionIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _get_owned_quiz(quiz_id, user, db)
    _validate_question(data)
    question = models.Question(
        quiz_id=quiz_id,
        text=data.text,
        options=data.options,
        correct_index=data.correct_index,
        explanation=data.explanation,
        order=data.order,
    )
    db.add(question)
    db.commit()
    db.refresh(question)
    return question


@app.put("/api/questions/{question_id}", response_model=QuestionOut)
def update_question(
    question_id: int,
    data: QuestionIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    question = db.get(models.Question, question_id)
    if question is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    _get_owned_quiz(question.quiz_id, user, db)
    _validate_question(data)
    question.text = data.text
    question.options = data.options
    question.correct_index = data.correct_index
    question.explanation = data.explanation
    question.order = data.order
    db.commit()
    db.refresh(question)
    return question


@app.delete("/api/questions/{question_id}", status_code=204)
def delete_question(
    question_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    question = db.get(models.Question, question_id)
    if question is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    _get_owned_quiz(question.quiz_id, user, db)
    db.delete(question)
    db.commit()


# --------------------------------------------------------------------------
# Statistics (Week 5)
# --------------------------------------------------------------------------
@app.get("/api/quizzes/{quiz_id}/stats", response_model=QuizStatsOut)
def quiz_stats(
    quiz_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = db.get(models.Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    # Aggregates only (no names), so any teacher may look; owners always can.
    if quiz.creator_id != user.id and user.role != "teacher":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Teachers and the quiz owner only")

    attempts, players, score_sum, total_sum = db.query(
        func.count(models.Attempt.id),
        func.count(distinct(models.Attempt.user_id)),
        func.coalesce(func.sum(models.Attempt.score), 0),
        func.coalesce(func.sum(models.Attempt.total), 0),
    ).filter(models.Attempt.quiz_id == quiz_id).one()

    questions = _ordered_questions(quiz_id, db)
    counts: dict[tuple[int, int | None], int] = {
        (qid, chosen): n
        for qid, chosen, n in db.query(
            models.Answer.question_id, models.Answer.chosen, func.count(models.Answer.id)
        )
        .filter(models.Answer.question_id.in_([q.id for q in questions]))
        .group_by(models.Answer.question_id, models.Answer.chosen)
        .all()
    }
    q_stats = []
    for q in questions:
        options = [
            OptionStat(text=t, count=counts.get((q.id, i), 0), correct=i == q.correct_index)
            for i, t in enumerate(q.options)
        ]
        # "Answered" includes timeouts (chosen = null), which count as wrong.
        answered = sum(o.count for o in options) + counts.get((q.id, None), 0)
        right = options[q.correct_index].count if q.correct_index < len(options) else 0
        q_stats.append(QuestionStat(
            id=q.id, text=q.text, answered=answered,
            correct_rate=right / answered if answered else None, options=options,
        ))

    return QuizStatsOut(
        quiz=_quizzes_out([quiz], db)[0],
        attempts=attempts,
        players=players,
        avg_pct=score_sum / total_sum if total_sum else None,
        questions=q_stats,
    )


# --------------------------------------------------------------------------
# Live games (Week 5)
# --------------------------------------------------------------------------
@app.post("/api/live-games", response_model=LiveInfoOut, status_code=201)
def create_live_game(
    data: LiveCreateIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role != "teacher":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Turn on Teacher mode in your profile to host live games.",
        )
    ratelimit.hit(f"live-create:{user.id}", 30, 3600)
    quiz = db.get(models.Quiz, data.quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    questions = _ordered_questions(quiz.id, db)
    if not questions:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This quiz has no questions.")
    return live.create_game(db, quiz, questions, user).info()


@app.get("/api/live-games/{code}", response_model=LiveInfoOut)
def get_live_game(code: str, request: Request):
    # Also makes guessing codes impractical (32^5 possibilities).
    ratelimit.hit(f"live-lookup:{ratelimit.client_ip(request)}", 120, 60)
    game = live.games.get(code.strip().upper())
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No game with that code. Check it and try again.")
    return game.info()


def _member_for_token(token: object) -> live.Member | None:
    if not isinstance(token, str) or not token:
        return None
    db = SessionLocal()
    try:
        user = user_from_token(token, db)
        return live.Member(user.id, live.display_name(user)) if user else None
    finally:
        db.close()


async def _ws_fail(ws: WebSocket, code: int, message: str) -> None:
    await ws.send_json({"type": "error", "message": message, "fatal": True})
    await ws.close(code=code)


@app.websocket("/ws/live-games/{code}")
async def live_game_ws(websocket: WebSocket, code: str):
    await websocket.accept()
    # First message must be {"type": "auth", "token": "<jwt>"}: keeps the
    # token out of URLs (and therefore out of proxy/server logs).
    try:
        first = await asyncio.wait_for(websocket.receive_json(), timeout=10)
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError):
        await websocket.close(code=4401)
        return
    token = first.get("token") if isinstance(first, dict) else None
    member = await asyncio.to_thread(_member_for_token, token)
    if member is None:
        await _ws_fail(websocket, 4401, "Please sign in again.")
        return
    try:
        ratelimit.hit(f"ws:{member.id}", 30, 60)
    except HTTPException as e:
        await _ws_fail(websocket, 4429, e.detail)
        return
    game = live.games.get(code.strip().upper())
    if game is None:
        await _ws_fail(websocket, 4404, "No game with that code. Check it and try again.")
        return
    problem = await game.connect(websocket, member)
    if problem:
        await _ws_fail(websocket, 4403, problem)
        return

    try:
        while True:
            try:
                msg = json.loads(await websocket.receive_text())
            except ValueError:
                continue
            if isinstance(msg, dict):
                await game.handle(member, msg)
    except WebSocketDisconnect:
        pass
    finally:
        await game.disconnect(websocket)


# --------------------------------------------------------------------------
# Moderation
# --------------------------------------------------------------------------
@app.post("/api/quizzes/{quiz_id}/report", status_code=204)
def report_quiz(
    quiz_id: int,
    data: ReportIn,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ratelimit.hit(f"report:{user.id}", 30, 3600)
    if db.get(models.Quiz, quiz_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    db.add(models.Report(quiz_id=quiz_id, user_id=user.id, reason=data.reason.strip()))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # already reported by this user: nothing to do


@app.get("/api/admin/reports", response_model=list[ReportedQuizOut])
def list_reports(
    _: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Reported quizzes, most-reported first."""
    rows = (
        db.query(
            models.Report.quiz_id,
            func.count(models.Report.id),
            func.max(models.Report.created_at),
        )
        .group_by(models.Report.quiz_id)
        .order_by(func.count(models.Report.id).desc(), func.max(models.Report.created_at).desc())
        .all()
    )
    ids = [r[0] for r in rows]
    quizzes = {
        q.id: q
        for q in _quizzes_out(db.query(models.Quiz).filter(models.Quiz.id.in_(ids)).all(), db)
    }
    reasons: dict[int, set[str]] = {}
    for quiz_id, reason in (
        db.query(models.Report.quiz_id, models.Report.reason)
        .filter(models.Report.quiz_id.in_(ids))
        .all()
    ):
        reasons.setdefault(quiz_id, set()).add(reason)
    return [
        ReportedQuizOut(
            quiz=quizzes[qid], reports=n, reasons=sorted(reasons.get(qid, ())), last_reported=last,
        )
        for qid, n, last in rows
        if qid in quizzes
    ]


@app.delete("/api/admin/reports/{quiz_id}", status_code=204)
def dismiss_reports(
    quiz_id: int,
    _: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    db.query(models.Report).filter(models.Report.quiz_id == quiz_id).delete()
    db.commit()


@app.get("/api/admin/users", response_model=list[UserOut])
def search_users(
    q: str = "",
    _: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Find users by name or @username; with no query, list the teachers."""
    query = db.query(models.User)
    term = q.strip().lstrip("@")
    if term:
        like = f"%{term}%"
        query = query.filter(
            or_(models.User.first_name.ilike(like), models.User.username.ilike(like))
        )
    else:
        query = query.filter(models.User.role == "teacher")
    return query.order_by(models.User.first_name).limit(30).all()


@app.put("/api/admin/users/{user_id}", response_model=UserOut)
def set_user_role(
    user_id: int,
    data: RoleIn,
    _: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.get(models.User, user_id)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    target.role = data.role
    db.commit()
    db.refresh(target)
    return target
