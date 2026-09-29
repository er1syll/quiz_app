from datetime import datetime, timezone

from sqlalchemy import (
    Column, Integer, BigInteger, String, ForeignKey, JSON, Boolean, DateTime,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from database import Base

ROLES = ("student", "teacher")


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    telegram_id = Column(BigInteger, unique=True, index=True, nullable=False)
    username = Column(String, nullable=True)
    first_name = Column(String, nullable=False, default="")
    role = Column(String, nullable=False, default="student")
    xp = Column(Integer, nullable=False, default=0)


class Quiz(Base):
    __tablename__ = "quizzes"
    id = Column(Integer, primary_key=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    title = Column(String, nullable=False)
    description = Column(String, nullable=True)
    category = Column(String, nullable=True)

    questions = relationship(
        "Question", cascade="all, delete-orphan", backref="quiz"
    )


class Question(Base):
    __tablename__ = "questions"
    id = Column(Integer, primary_key=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    text = Column(String, nullable=False)
    options = Column(JSON, nullable=False)
    correct_index = Column(Integer, nullable=False)
    explanation = Column(String, nullable=True)
    order = Column(Integer, nullable=False, default=0)


class Attempt(Base):
    __tablename__ = "attempts"
    # Speeds up "your best score on this quiz" (the XP rule).
    __table_args__ = (Index("ix_attempts_user_quiz", "user_id", "quiz_id"),)
    id = Column(Integer, primary_key=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    score = Column(Integer, nullable=False)
    total = Column(Integer, nullable=False)


# --- Week 5: statistics + live games ------------------------------------------
# New tables only (create_all adds them to an existing DB; no migration needed).
# ON DELETE CASCADE keeps quiz/question deletion working.


class Answer(Base):
    """One answered question within an attempt (solo or live). Feeds stats."""
    __tablename__ = "answers"
    id = Column(Integer, primary_key=True)
    attempt_id = Column(
        Integer, ForeignKey("attempts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id = Column(
        Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    chosen = Column(Integer, nullable=True)  # null = ran out of time
    is_correct = Column(Boolean, nullable=False)


class LiveGame(Base):
    __tablename__ = "live_games"
    id = Column(Integer, primary_key=True)
    code = Column(String(8), nullable=False, index=True)
    quiz_id = Column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False
    )
    host_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String, nullable=False, default="lobby")
    question_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_now)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    players = relationship(
        "LivePlayer", cascade="all, delete-orphan", passive_deletes=True,
        order_by="LivePlayer.points.desc()",
    )


class LivePlayer(Base):
    """Final result of one player in a finished live game."""
    __tablename__ = "live_players"
    id = Column(Integer, primary_key=True)
    game_id = Column(
        Integer, ForeignKey("live_games.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    points = Column(Integer, nullable=False, default=0)
    correct = Column(Integer, nullable=False, default=0)


# --- Moderation ---------------------------------------------------------------


class Report(Base):
    """A user flagging a quiz as inappropriate. Admins review these."""
    __tablename__ = "reports"
    __table_args__ = (UniqueConstraint("quiz_id", "user_id", name="uq_reports_quiz_user"),)
    id = Column(Integer, primary_key=True)
    quiz_id = Column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reason = Column(String(200), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_now)
