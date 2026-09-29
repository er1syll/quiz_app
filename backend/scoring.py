"""XP rules, shared by solo attempts (main.py) and live games (live.py)."""
from sqlalchemy import func
from sqlalchemy.orm import Session

import models

XP_PER_CORRECT = 10


def best_score(db: Session, user_id: int, quiz_id: int) -> int:
    """The user's best score on a quiz so far (0 if never played)."""
    return db.query(func.coalesce(func.max(models.Attempt.score), 0)).filter(
        models.Attempt.user_id == user_id, models.Attempt.quiz_id == quiz_id
    ).scalar()


def xp_for(score: int, best_before: int) -> int:
    """XP only for correct answers beyond your previous best on that quiz, so
    replaying a quiz you've mastered can't farm the leaderboard."""
    return XP_PER_CORRECT * max(0, score - best_before)
