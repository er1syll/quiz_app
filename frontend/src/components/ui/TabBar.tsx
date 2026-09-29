import { haptic } from "../../telegram";
import { Icon, type IconName } from "./Icon";

export type Tab = "home" | "teach" | "leaderboard" | "profile";

const TABS: { id: Tab; label: string; icon: IconName; teacherOnly?: boolean }[] = [
  { id: "home", label: "Quizzes", icon: "home" },
  { id: "teach", label: "Classroom", icon: "users", teacherOnly: true },
  { id: "leaderboard", label: "Top", icon: "trophy" },
  { id: "profile", label: "Profile", icon: "user" },
];

export function TabBar({
  active,
  teacher,
  onChange,
}: {
  active: Tab;
  teacher: boolean;
  onChange: (tab: Tab) => void;
}) {
  return (
    <nav className="pb-safe shrink-0 border-t border-line bg-surface" aria-label="Main">
      <ul className="flex">
        {TABS.filter((t) => teacher || !t.teacherOnly).map((t) => {
          const on = t.id === active;
          return (
            <li key={t.id} className="flex-1">
              <button
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => {
                  if (!on) haptic.select();
                  onChange(t.id);
                }}
                className={`flex w-full flex-col items-center gap-0.5 pt-2 pb-1 text-[12px] font-semibold transition-colors ${on ? "text-accent" : "text-muted"}`}
              >
                <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${on ? "bg-accent-soft" : ""}`}>
                  <Icon name={t.icon} size={22} strokeWidth={on ? 2.4 : 2} />
                </span>
                {t.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
