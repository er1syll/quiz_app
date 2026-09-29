# Project Roadmap

Based on the proposed development order, here is our roadmap.

## WEEK 1: Core MVP (Frontend Only)
**Goal:** Get one beautiful quiz working from beginning to end with local data.
- [ ] Scaffold React app with Vite + TypeScript
- [ ] Setup Tailwind CSS
- [ ] Hardcode 10 Kazakhstan History questions
- [ ] Build **Home** screen
- [ ] Build **Quiz** screen (Question counter, selection, feedback, progress bar)
- [ ] Build **Results** screen (Final score)

## WEEK 2: Backend & Database
**Goal:** Move from hardcoded data to a real database and API.
- [ ] Setup FastAPI project
- [ ] Setup PostgreSQL database and SQLAlchemy models
- [ ] Implement `GET /quizzes` API
- [ ] Implement `POST /quizzes/{id}/attempts` API
- [ ] Connect React frontend to fetch questions from FastAPI

## WEEK 3: Telegram Integration
**Goal:** Turn it into a real Telegram Mini App.
- [ ] Create Telegram Bot via 222
- [ ] Setup grammY bot project
- [ ] Implement Telegram Mini App initialization in React
- [ ] Implement Telegram authentication in FastAPI
- [ ] Track user profiles and XP in DB

## WEEK 4: Quiz Creation (UGC)
**Goal:** Let users create their own quizzes.
- [ ] Build "Create Quiz" frontend flow (Title, Add Questions, Publish)
- [ ] Implement Quiz Creation API endpoints in FastAPI
- [ ] Add User Profiles to view created quizzes and play history

## WEEK 5+: Teacher Mode & Live Games
**Goal:** Add multiplayer/classroom functionality.
- [ ] Add `role` (student/teacher) to users
- [ ] Build Teacher Dashboard
- [ ] Implement "Start Live Quiz" generating game codes (e.g., `KZ82F`)
- [ ] Implement WebSockets for real-time live results
- [ ] Build Leaderboard and Statistics
