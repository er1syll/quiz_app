from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

import config
import models
from database import engine, Base, get_db
from auth import (
    TelegramAuthError,
    verify_init_data,
    upsert_user,
    create_jwt,
    get_current_user,
    get_current_user_optional,
)

Base.metadata.create_all(bind=engine)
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
XP_PER_CORRECT = 10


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


class AttemptIn(BaseModel):
    score: int
    total: int


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def _get_owned_quiz(quiz_id: int, user: models.User, db: Session) -> models.Quiz:
    quiz = db.get(models.Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz not found")
    if quiz.creator_id != user.id:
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
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "correct_index out of range for options",
        )


# --------------------------------------------------------------------------
# Auth (Week 3)
# --------------------------------------------------------------------------
@app.post("/api/auth/telegram", response_model=AuthOut)
def auth_telegram(data: TelegramAuthIn, db: Session = Depends(get_db)):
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
    return (
        db.query(models.Question)
        .filter_by(quiz_id=quiz_id)
        .order_by(models.Question.order)
        .all()
    )


@app.post("/quizzes/{quiz_id}/attempts")
def create_attempt(
    quiz_id: int,
    data: AttemptIn,
    db: Session = Depends(get_db),
    user: models.User | None = Depends(get_current_user_optional),
):
    attempt = models.Attempt(
        quiz_id=quiz_id,
        score=data.score,
        total=data.total,
        user_id=user.id if user else None,
    )
    db.add(attempt)

    xp_awarded = 0
    if user is not None:
        xp_awarded = XP_PER_CORRECT * data.score
        user.xp = (user.xp or 0) + xp_awarded

    db.commit()
    db.refresh(attempt)
    return {
        "id": attempt.id,
        "score": attempt.score,
        "total": attempt.total,
        "xp_awarded": xp_awarded,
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
    quiz = _get_owned_quiz(quiz_id, user, db)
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
