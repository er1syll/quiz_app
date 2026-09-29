"""Load the starter Kazakhstan History quiz.

    ./venv/bin/python seed.py            # add it if the database has no quizzes (safe)
    ./venv/bin/python seed.py --reset    # DEV ONLY: wipe every table, then seed

Run migrate.py first so the tables exist. `--reset` is refused when
APP_ENV=production.
"""
import sys

from sqlalchemy import text

import config
import models
from database import SessionLocal, engine

QUESTIONS = [
    {
        "text": "Who founded the Kazakh Khanate?",
        "options": ["Kerey and Janibek", "Ablai Khan", "Tauke Khan", "Kasym Khan"],
        "correct_index": 0,
    },
    {
        "text": "In which year did Kazakhstan gain independence?",
        "options": ["1989", "1991", "1993", "1995"],
        "correct_index": 1,
    },
    {
        "text": "What is the capital city of Kazakhstan?",
        "options": ["Almaty", "Shymkent", "Astana", "Semey"],
        "correct_index": 2,
    },
    {
        "text": "What is the largest ethnic group in Kazakhstan?",
        "options": ["Russians", "Uzbeks", "Kazakhs", "Uyghurs"],
        "correct_index": 2,
    },
    {
        "text": "What animals are depicted on the Kazakhstan coat of arms?",
        "options": ["Eagle and Wolf", "Tulpar (winged horse) and Saiga", "Snow Leopard and Eagle", "Horse and Bull"],
        "correct_index": 1,
    },
    {
        "text": "Which ancient trade route passed through Kazakhstan?",
        "options": ["Amber Road", "Silk Road", "Spice Route", "Incense Trail"],
        "correct_index": 1,
    },
    {
        "text": "Who was the first President of Kazakhstan?",
        "options": ["Kassym-Jomart Tokayev", "Nursultan Nazarbayev", "Dinmukhamed Kunayev", "Akezhan Kazhegeldin"],
        "correct_index": 1,
    },
    {
        "text": "What is the traditional Kazakh portable dwelling called?",
        "options": ["Tipi", "Ger", "Yurt", "Wigwam"],
        "correct_index": 2,
    },
    {
        "text": "Kazakhstan shares its longest border with which country?",
        "options": ["Russia", "China", "Uzbekistan", "Kyrgyzstan"],
        "correct_index": 0,
    },
    {
        "text": "What was the historic name of the capital Astana during Soviet times?",
        "options": ["Alma-Ata", "Tselinograd", "Semipalatinsk", "Karaganda"],
        "correct_index": 1,
    },
]


def reset() -> None:
    if config.PRODUCTION:
        sys.exit("Refusing to --reset: APP_ENV=production. This would delete all data.")
    tables = ", ".join(t.name for t in models.Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    print("All tables emptied.")


def seed() -> None:
    db = SessionLocal()
    try:
        if db.query(models.Quiz).count():
            print("Quizzes already exist; nothing to seed.")
            return
        # creator_id=None: an official quiz, shown without a "Created by" line.
        quiz = models.Quiz(
            title="Kazakhstan History",
            description="Test your knowledge of Kazakhstan's history and culture.",
            category="History",
        )
        db.add(quiz)
        db.flush()
        for i, q in enumerate(QUESTIONS):
            db.add(models.Question(quiz_id=quiz.id, order=i, **q))
        db.commit()
        print(f"Seeded quiz {quiz.id} with {len(QUESTIONS)} questions.")
    finally:
        db.close()


if __name__ == "__main__":
    if "--reset" in sys.argv:
        reset()
    seed()
