# Database Schema (PostgreSQL)

Here is the proposed database schema for when we integrate PostgreSQL in Week 2.

## Users
- `id`: UUID (Primary Key)
- `telegram_id`: BigInt (Unique, Indexed) - *Used for Telegram login*
- `username`: String (Nullable)
- `first_name`: String
- `role`: Enum ('student', 'teacher') - *Default: 'student'*
- `xp`: Integer - *Default: 0*
- `created_at`: Timestamp
- `updated_at`: Timestamp

## Quizzes
- `id`: UUID (Primary Key)
- `creator_id`: UUID (Foreign Key -> Users.id)
- `title`: String
- `description`: Text (Nullable)
- `category`: String
- `visibility`: Enum ('public', 'private') - *Default: 'public'*
- `created_at`: Timestamp
- `updated_at`: Timestamp

## Questions
- `id`: UUID (Primary Key)
- `quiz_id`: UUID (Foreign Key -> Quizzes.id, Cascade Delete)
- `question_text`: Text
- `options`: JSONB (Array of 4 strings)
- `correct_answer_index`: Integer (0-3)
- `explanation`: Text (Nullable) - *Shown after answering*
- `order`: Integer - *To keep questions in specific order*

## Attempts (Quiz Plays)
- `id`: UUID (Primary Key)
- `user_id`: UUID (Foreign Key -> Users.id)
- `quiz_id`: UUID (Foreign Key -> Quizzes.id)
- `score`: Integer
- `total_questions`: Integer
- `completed_at`: Timestamp
