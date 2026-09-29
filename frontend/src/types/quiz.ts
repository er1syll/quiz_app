export interface Question {
  id: number;
  question: string;
  options: string[];
  correct: number;
  explanation: string | null;
}

export interface User {
  id: number;
  telegram_id: number;
  username: string | null;
  first_name: string;
  role: string;
  xp: number;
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
  | { status: "done"; xp: number }
  | { status: "guest" }
  | { status: "error" };
