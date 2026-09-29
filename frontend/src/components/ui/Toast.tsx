import { useEffect } from "react";

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 2400);
    return () => clearTimeout(t);
  }, [message, onDone]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
    >
      {message && (
        <div className="animate-pop-in rounded-full bg-ink px-4 py-2.5 text-[15px] font-semibold text-bg shadow-card">
          {message}
        </div>
      )}
    </div>
  );
}
