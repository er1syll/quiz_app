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
## Teacher Mode / Live Games (Future)
- `POST /api/live-games`: Start a live game session (generates a 5-letter game code like `KZ82F`).
- `GET /api/live-games/{code}`: Join a live game session via code.
- `WebSocket /ws/live-games/{code}`: Real-time connection for live game events (students joining, next question, live leaderboard).