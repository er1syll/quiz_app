import type { ReactNode, Ref } from "react";
import { useBackButton } from "../../hooks/useBackButton";
import { Icon } from "./Icon";
import { IconButton } from "./Button";

/**
 * Standard screen layout: optional header, a scrolling body, and an optional
 * footer pinned above the safe area (for the main action button).
 *
 * `onBack` wires up Telegram's native header back button; outside Telegram
 * (plain browser) an in-app back button is drawn instead.
 */
export function Screen({
  title,
  onBack,
  actions,
  footer,
  bodyRef,
  children,
}: {
  title?: ReactNode;
  onBack?: () => void;
  actions?: ReactNode;
  footer?: ReactNode;
  bodyRef?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  const native = useBackButton(onBack);
  const showHeader = title || actions || (onBack && !native);

  return (
    <div className="flex h-full flex-col animate-screen-in">
      {showHeader && (
        <header className="flex min-h-14 shrink-0 items-center gap-3 px-4 pt-2 pb-2">
          {onBack && !native && (
            <IconButton label="Back" onClick={onBack}>
              <Icon name="back" />
            </IconButton>
          )}
          <div className="min-w-0 flex-1 truncate font-display text-xl font-extrabold">{title}</div>
          {actions}
        </header>
      )}
      <main ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {children}
      </main>
      {footer && (
        <div className="pb-safe shrink-0 border-t border-line bg-surface px-4 pt-3">{footer}</div>
      )}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between px-1">
      <h2 className="font-display text-lg font-extrabold">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({
  emoji,
  title,
  body,
  action,
}: {
  emoji: string;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-line px-6 py-8 text-center">
      <div className="mb-2 text-4xl" aria-hidden="true">{emoji}</div>
      <p className="font-display text-lg font-extrabold">{title}</p>
      {body && <p className="mt-1 max-w-xs text-[15px] text-muted">{body}</p>}
      {action && <div className="mt-4 w-full max-w-60">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center" role="alert">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-danger-soft text-danger">
        <Icon name="alert" size={28} />
      </div>
      <p className="font-display text-lg font-extrabold">Something went wrong</p>
      <p className="mt-1 max-w-xs text-[15px] text-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent-soft px-5 py-2.5 font-semibold text-accent active:scale-95"
      >
        <Icon name="retry" size={18} /> Try again
      </button>
    </div>
  );
}
