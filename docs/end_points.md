# API Endpoints (FastAPI)
Here are the REST API endpoints we will build in Week 2 and Week 4.
## Users & Authentication
- `POST /api/auth/telegram`: Authenticate user via Telegram `initData`. Returns JWT token.
- `GET /api/users/me`: Get current user profile (stats, XP, role, quizzes played).
## Quizzes (Playing)
- `GET /api/quizzes`: List public quizzes (with pagination and category filters).
- `GET /api/quizzes/{quiz_id}`: Get quiz details and questions. *(Note: correct answers are stripped out so users can't cheat!)*
- `POST /api/quizzes/{quiz_id}/attempts`: Submit quiz answers, calculate score, update user XP, and return results + explanations.
## Quiz Management (Creation)
- `GET /api/users/me/quizzes`: List quizzes created by the current user.
- `POST /api/quizzes`: Create a new quiz (title, description, category).
- `PUT /api/quizzes/{quiz_id}`: Update quiz details.
- `DELETE /api/quizzes/{quiz_id}`: Delete a quiz.
## Questions Management
- `POST /api/quizzes/{quiz_id}/questions`: Add a question to a quiz.
- `PUT /api/questions/{question_id}`: Edit a specific question.
- `DELETE /api/questions/{question_id}`: Remove a question.
## Teacher Mode, Live Games & Statistics (Week 5)
- `PUT /api/users/me`: `{ "role": "student" | "teacher" }` — switch Teacher mode.
- `GET /api/users/me/stats`: quizzes played, accuracy, rank, live games played.
- `GET /api/users/me/live-games`: games you hosted, with final standings.
- `GET /api/quizzes/{quiz_id}/stats`: plays, players, average score, per-question correct rate and answer counts (teachers and the quiz owner).
- `GET /api/leaderboard`: top players by XP, plus your own rank.
- `POST /api/live-games`: `{ "quiz_id": 1 }` → `{ "code": "KZ82F", ... }`. Teachers only.
- `GET /api/live-games/{code}`: check a code before joining (case-insensitive).
- `WebSocket /ws/live-games/{code}`: real-time game.
  - First client message must be `{"type": "auth", "token": "<jwt>"}` (keeps the token out of URLs and logs).
  - Server → client: `{"type": "state", ...}` — a full snapshot after every change, personalised per user
    (the correct answer is only included after the reveal), or `{"type": "error", "message", "fatal"}`.
  - Host → server: `{"type": "start" | "reveal" | "next" | "end"}`. Player → server: `{"type": "answer", "option": 2}`.
  - Flow: `lobby → question → reveal → question … → finished`. Questions time out after 20 s and reveal early
    once every connected player has answered. Faster correct answers earn more points (500–1000);
    XP is still 10 per correct answer, saved when the game ends.

Solo attempts: `POST /quizzes/{quiz_id}/attempts` now takes `{ "answers": [{ "question_id", "chosen" }] }`
and the server computes the score (clients can no longer submit one).
