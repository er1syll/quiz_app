"""Reset the database and load the starter Kazakhstan History quiz.

WARNING: this DROPS all tables and recreates them, then reseeds. Since we
don't use Alembic yet, run this after model changes to get a clean schema.

    ./venv/bin/python seed.py
"""
from database import SessionLocal, engine, Base
import models

# Clean slate: drop + recreate all tables to pick up schema changes.
Base.metadata.drop_all(bind=engine)
Base.metadata.create_all(bind=engine)

db = SessionLocal()

# A demo creator so the seed quiz has an owner (and DEV_MODE logs in as this
# same Telegram id, so you immediately "own" the starter quiz in dev).
creator = models.User(
    telegram_id=999000001, username="dev_user", first_name="Dev", xp=0
)
db.add(creator)
db.commit()
db.refresh(creator)

quiz = models.Quiz(
    title="Kazakhstan History",
    description="Test your knowledge of Kazakhstan's history and culture.",
    category="History",
    creator_id=creator.id,
)
db.add(quiz)
db.commit()

questions = [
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
for i, q in enumerate(questions):
    db.add(models.Question(quiz_id=quiz.id, order=i, **q))
db.commit()
print(f"Seeded quiz {quiz.id} with {len(questions)} questions, owner user {creator.id}.")
