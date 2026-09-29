# Project Roadmap

Based on the proposed development order, here is our roadmap.

## WEEK 1: Core MVP (Frontend Only)
**Goal:** Get one beautiful quiz working from beginning to end with local data.
- [x] Scaffold React app with Vite + TypeScript
- [x] Setup Tailwind CSS
- [x] Hardcode 10 Kazakhstan History questions
- [x] Build **Home** screen
- [x] Build **Quiz** screen (Question counter, selection, feedback, progress bar)
- [x] Build **Results** screen (Final score)

## WEEK 2: Backend & Database
**Goal:** Move from hardcoded data to a real database and API.
- [x] Setup FastAPI project
- [x] Setup PostgreSQL database and SQLAlchemy models
- [x] Implement `GET /quizzes` API
- [x] Implement `POST /quizzes/{id}/attempts` API
- [x] Connect React frontend to fetch questions from FastAPI

## WEEK 3: Telegram Integration
**Goal:** Turn it into a real Telegram Mini App.
- [x] Create Telegram Bot via @BotFather
- [x] Setup grammY bot project
- [x] Implement Telegram Mini App initialization in React
- [x] Implement Telegram authentication in FastAPI
- [x] Track user profiles and XP in DB

## WEEK 4: Quiz Creation (UGC)
**Goal:** Let users create their own quizzes.
- [x] Build "Create Quiz" frontend flow (Title, Add Questions, Publish)
- [x] Implement Quiz Creation API endpoints in FastAPI
- [x] Add User Profiles to view created quizzes and play history

## WEEK 5+: Teacher Mode & Live Games
**Goal:** Add multiplayer/classroom functionality.
- [x] Add `role` (student/teacher) to users — self-service "Teacher mode" switch in Profile
- [x] Build Teacher Dashboard — the Classroom tab
- [x] Implement "Start Live Quiz" generating game codes (e.g., `KZ82F`)
- [x] Implement WebSockets for real-time live results
- [x] Build Leaderboard and Statistics — XP leaderboard, per-quiz question stats, profile stats
