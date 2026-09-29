import type {
  Question,
  User,
  QuizSummary,
  DraftQuestion,
  Leaderboard,
} from "./types/quiz";
import { getInitData } from "./telegram";

// Empty (the default in .env) = same-origin, proxied by Vite to the backend.
const API_BASE = import.meta.env.VITE_API_URL ?? "";
const TOKEN_KEY = "kzquiz_token";

// ---------------------------------------------------------------------------
// Auth token storage (module cache + localStorage, which can throw in some
// webviews / private modes — the app must still work without it)
// ---------------------------------------------------------------------------
function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let token: string | null = readStoredToken();

function setToken(value: string | null) {
  token = value;
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore: the in-memory token still works for this session.
  }
}

function authHeaders(): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function asError(res: Response, fallback: string): Promise<Error> {
  try {
    const body = await res.json();
    const detail = typeof body.detail === "string" ? body.detail : null;
    return new Error(detail ?? `${fallback} (${res.status})`);
  } catch {
    return new Error(`${fallback} (${res.status})`);
  }
}

async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await asError(res, fallback);
  return res.status === 204 ? (undefined as T) : res.json();
}

// ---------------------------------------------------------------------------
// Wire shapes (match backend/main.py)
// ---------------------------------------------------------------------------
interface ApiQuestion {
  id: number;
  quiz_id: number;
  text: string;
  options: string[];
  correct_index: number;
  explanation: string | null;
}

function toQuestion(q: ApiQuestion): Question {
  return {
    id: q.id,
    question: q.text,
    options: q.options,
    correct: q.correct_index,
    explanation: q.explanation,
  };
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
/** Authenticate via Telegram initData (or DEV_MODE fallback). Returns the user. */
export async function authenticate(): Promise<User> {
  try {
    const data = await request<{ token: string; user: User }>(
      "/api/auth/telegram",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ init_data: getInitData() }),
      },
      "Login failed",
    );
    setToken(data.token);
    return data.user;
  } catch (e) {
    // Don't keep acting as whoever the stale token belonged to.
    setToken(null);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------
export function listQuizzes(): Promise<QuizSummary[]> {
  return request("/quizzes", {}, "Failed to load quizzes");
}

// Questions don't change once published, so cache per quiz: the intro screen
// prefetches and Start is then instant.
const questionCache = new Map<number, Promise<Question[]>>();

export function fetchQuestions(quizId: number): Promise<Question[]> {
  let cached = questionCache.get(quizId);
  if (!cached) {
    cached = request<ApiQuestion[]>(`/quizzes/${quizId}/questions`, {}, "Failed to load quiz")
      .then((qs) => qs.map(toQuestion));
    // Don't cache failures.
    cached.catch(() => questionCache.delete(quizId));
    questionCache.set(quizId, cached);
  }
  return cached;
}

export interface AttemptResult {
  id: number;
  score: number;
  total: number;
  xp_awarded: number;
  xp_total: number | null;
}

export function submitAttempt(
  quizId: number,
  score: number,
  total: number,
): Promise<AttemptResult> {
  return request(
    `/quizzes/${quizId}/attempts`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ score, total }),
    },
    "Failed to submit attempt",
  );
}

export function getLeaderboard(): Promise<Leaderboard> {
  return request("/api/leaderboard", { headers: authHeaders() }, "Failed to load leaderboard");
}

// ---------------------------------------------------------------------------
// Quiz creation
// ---------------------------------------------------------------------------
export function createQuiz(input: {
  title: string;
  description?: string;
  category?: string;
  questions: DraftQuestion[];
}): Promise<QuizSummary> {
  return request(
    "/api/quizzes",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(input),
    },
    "Failed to publish quiz",
  );
}

export function getMyQuizzes(): Promise<QuizSummary[]> {
  return request("/api/users/me/quizzes", { headers: authHeaders() }, "Failed to load your quizzes");
}

export async function deleteQuiz(quizId: number): Promise<void> {
  await request(
    `/api/quizzes/${quizId}`,
    { method: "DELETE", headers: authHeaders() },
    "Failed to delete quiz",
  );
  questionCache.delete(quizId);
}
