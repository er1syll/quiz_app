import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-on-accent shadow-card",
  secondary: "bg-surface text-accent border border-line",
  ghost: "text-muted",
  danger: "bg-danger-soft text-danger",
};

export function Button({
  variant = "primary",
  full = true,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`${full ? "w-full" : ""} inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-5 font-display text-[17px] font-extrabold transition-transform duration-100 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Round icon-only button for headers. */
export function IconButton({
  label,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-card transition-transform active:scale-90 focus-visible:outline-2 focus-visible:outline-accent ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
