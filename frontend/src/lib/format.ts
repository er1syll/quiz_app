export const CATEGORIES = [
  { name: "History", emoji: "🏛️" },
  { name: "Geography", emoji: "🗺️" },
  { name: "Culture", emoji: "🎭" },
  { name: "Language", emoji: "🔤" },
  { name: "Nature", emoji: "🏔️" },
  { name: "Sport", emoji: "🏅" },
  { name: "Food", emoji: "🍲" },
  { name: "Other", emoji: "🧠" },
] as const;

export function categoryEmoji(category: string | null | undefined): string {
  const match = CATEGORIES.find(
    (c) => c.name.toLowerCase() === category?.trim().toLowerCase(),
  );
  return match?.emoji ?? "🧠";
}

export const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

export const XP_PER_CORRECT = 10; // mirrors backend/main.py
const XP_PER_LEVEL = 100;

export function levelFor(xp: number) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const into = xp % XP_PER_LEVEL;
  return { level, into, needed: XP_PER_LEVEL, pct: into / XP_PER_LEVEL };
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Rough play time: ~15 s per question, at least a minute. */
export function estimateMinutes(questionCount: number): number {
  return Math.max(1, Math.round((questionCount * 15) / 60));
}

export function scoreVerdict(pct: number): { title: string; message: string } {
  if (pct === 1) return { title: "Perfect score!", message: "Every single one. You really know Kazakhstan." };
  if (pct >= 0.8) return { title: "Excellent!", message: "You're close to mastering this one." };
  if (pct >= 0.6) return { title: "Well done!", message: "Solid knowledge — review the misses below." };
  if (pct >= 0.4) return { title: "Not bad", message: "There's more to discover. Try it again?" };
  return { title: "Keep learning", message: "Every attempt teaches something. Check the answers below." };
}
