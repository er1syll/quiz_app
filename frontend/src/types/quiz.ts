export interface Question {
  id: number;
  question: string;
  options: string[];
  correct: number;
  explanation: string | null;
}

export type Role = "student" | "teacher";

export interface User {
  id: number;
  telegram_id: number;
  username: string | null;
  first_name: string;
  role: Role;
  xp: number;
  is_admin: boolean;
  /** False when only admins may grant Teacher mode (server setting). */
  can_enable_teacher: boolean;
}

export interface QuizSummary {
  id: number;
  creator_id: number | null;
  title: string;
  description: string | null;
  category: string | null;
  question_count: number;
  creator_name: string | null;
}

export interface LeaderEntry {
  id: number;
  first_name: string;
  username: string | null;
  xp: number;
  rank: number;
}

export interface Leaderboard {
  top: LeaderEntry[];
  me: LeaderEntry | null;
}

// One draft question in the "Create Quiz" flow.
export interface DraftQuestion {
  text: string;
  options: string[];
  correct_index: number;
  explanation?: string;
}

/** What the player picked for each question (null = not answered). */
export type Answers = (number | null)[];

export interface PlayResult {
  quiz: QuizSummary;
  questions: Question[];
  answers: Answers;
  score: number;
}

/** State of the XP award after a finished quiz. */
export type XpAward =
  | { status: "pending" }
  | { status: "done"; xp: number; bestBefore: number }
  | { status: "guest" }
  | { status: "error" };

// ---------------------------------------------------------------------------
// Statistics (Week 5)
// ---------------------------------------------------------------------------
export interface MyStats {
  played: number;
  answered: number;
  correct: number;
  accuracy: number | null;
  created: number;
  live_played: number;
  rank: number;
}

export interface OptionStat {
  text: string;
  count: number;
  correct: boolean;
}

export interface QuestionStat {
  id: number;
  text: string;
  answered: number;
  correct_rate: number | null;
  options: OptionStat[];
}

export interface QuizStats {
  quiz: QuizSummary;
  attempts: number;
  players: number;
  avg_pct: number | null;
  questions: QuestionStat[];
}

// ---------------------------------------------------------------------------
// Live games (Week 5) — mirrors backend/live.py Game.info() / snapshot()
// ---------------------------------------------------------------------------
export type LiveStatus = "lobby" | "question" | "reveal" | "finished";

export interface LiveInfo {
  code: string;
  quiz_id: number;
  quiz_title: string;
  status: LiveStatus;
  host_name: string;
  player_count: number;
  question_count: number;
}

export interface LivePlayer {
  id: number;
  name: string;
  points: number;
  correct: number;
  connected: boolean;
  answered: boolean;
}

export interface LiveState extends LiveInfo {
  type: "state";
  is_host: boolean;
  category: string | null;
  question_index: number;
  question_seconds: number;
  players: LivePlayer[];
  question?: { text: string; options: string[] };
  answered_count?: number;
  time_left_ms?: number;
  reveal?: { correct: number; counts: number[]; explanation: string | null };
  you?: {
    points: number;
    correct: number;
    rank: number;
    answer: number | null;
    last_points: number | null;
    xp: number | null;
  };
  /** Client-side: performance.now() when this snapshot arrived. */
  received_at: number;
}

export interface HostedGame {
  id: number;
  code: string;
  quiz_id: number;
  quiz_title: string;
  status: LiveStatus | "abandoned";
  created_at: string;
  question_count: number;
  players: { name: string; points: number; correct: number }[];
}

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------
export interface ReportedQuiz {
  quiz: QuizSummary;
  reports: number;
  reasons: string[];
  last_reported: string;
}
