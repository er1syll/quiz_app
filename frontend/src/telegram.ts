// Thin wrapper around the Telegram Mini App runtime (telegram-web-app.js,
// loaded via a <script> tag in index.html). Exposes just what the app needs
// and degrades gracefully when opened in a plain browser during development.
//
// Note: telegram-web-app.js defines window.Telegram.WebApp even in a plain
// browser (version "6.0", empty initData), so "is the object there" is not
// the same as "are we inside Telegram" — use isTelegram() for that.

type ImpactStyle = "light" | "medium" | "heavy" | "rigid" | "soft";
type NotificationType = "error" | "success" | "warning";

export interface TelegramUser {
  id: number;
  first_name?: string;
  username?: string;
  photo_url?: string;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: TelegramUser; start_param?: string };
  version: string;
  colorScheme?: "light" | "dark";
  isVersionAtLeast: (version: string) => boolean;
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  onEvent: (event: string, cb: () => void) => void;
  offEvent: (event: string, cb: () => void) => void;
  showConfirm?: (message: string, cb: (ok: boolean) => void) => void;
  openTelegramLink?: (url: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: ImpactStyle) => void;
    notificationOccurred: (type: NotificationType) => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const BOT_USERNAME: string = import.meta.env.VITE_BOT_USERNAME ?? "";

export function getWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

/** True when running inside the real Telegram client (has signed initData). */
export function isTelegram(): boolean {
  const wa = getWebApp();
  return !!wa && wa.initData.length > 0;
}

/** Inside Telegram and the client supports `version` (e.g. "6.1"). */
function supports(version: string): boolean {
  const wa = getWebApp();
  return isTelegram() && !!wa && wa.isVersionAtLeast(version);
}

/** Telegram's native header back button is available. */
export function hasNativeBackButton(): boolean {
  return supports("6.1");
}

function readCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function applyTheme(): void {
  const wa = getWebApp();
  const dark = isTelegram()
    ? wa?.colorScheme === "dark"
    : window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";

  // Match Telegram's header/background chrome to our palette.
  if (!wa || !supports("6.1")) return;
  const bg = readCssVar("--bg");
  try {
    wa.setHeaderColor?.(bg);
    wa.setBackgroundColor?.(bg);
    if (supports("7.10")) wa.setBottomBarColor?.(readCssVar("--surface"));
  } catch {
    // Non-fatal: purely cosmetic.
  }
}

/** Call once on startup: tell Telegram we're ready and set up the chrome. */
export function initTelegram(): void {
  applyTheme();
  const wa = getWebApp();
  if (!wa || !isTelegram()) {
    window
      .matchMedia?.("(prefers-color-scheme: dark)")
      .addEventListener?.("change", applyTheme);
    return;
  }
  try {
    wa.ready();
    wa.expand();
    // Without this, scrolling up inside the app drags the sheet closed.
    if (supports("7.7")) wa.disableVerticalSwipes?.();
    wa.onEvent("themeChanged", applyTheme);
  } catch {
    // Non-fatal: older clients may not support every method.
  }
}

/** Raw signed initData string to send to the backend (empty outside Telegram). */
export function getInitData(): string {
  return getWebApp()?.initData ?? "";
}

export function getTelegramUser(): TelegramUser | null {
  return isTelegram() ? getWebApp()?.initDataUnsafe?.user ?? null : null;
}

/**
 * Quiz id the app was opened for, if any: `?quiz=5` (set by the bot's
 * /start quiz_5 deep link) or a `startapp=quiz_5` direct link.
 */
export function getLaunchQuizId(): number | null {
  const raw = launchParam("quiz", /^quiz_(\d+)$/);
  const id = raw ? Number(raw) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Live game code the app was opened for: `?live=KZ82F` or `startapp=live_KZ82F`. */
export function getLaunchLiveCode(): string | null {
  const raw = launchParam("live", /^live_([A-Za-z0-9]{4,8})$/);
  return raw ? raw.toUpperCase() : null;
}

function launchParam(query: string, startParam: RegExp): string | null {
  const fromQuery = new URLSearchParams(window.location.search).get(query);
  const start = getWebApp()?.initDataUnsafe?.start_param ?? "";
  return fromQuery ?? startParam.exec(start)?.[1] ?? null;
}

// ---------------------------------------------------------------------------
// Haptics (no-ops outside Telegram)
// ---------------------------------------------------------------------------
export const haptic = {
  tap(style: ImpactStyle = "light") {
    if (supports("6.1")) getWebApp()?.HapticFeedback?.impactOccurred(style);
  },
  select() {
    if (supports("6.1")) getWebApp()?.HapticFeedback?.selectionChanged();
  },
  notify(type: NotificationType) {
    if (supports("6.1")) getWebApp()?.HapticFeedback?.notificationOccurred(type);
  },
};

// ---------------------------------------------------------------------------
// Dialogs, closing guard, sharing
// ---------------------------------------------------------------------------
export function confirmDialog(message: string): Promise<boolean> {
  const wa = getWebApp();
  if (wa?.showConfirm && supports("6.2")) {
    return new Promise((resolve) => wa.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

/** Ask Telegram to confirm before the user closes the app (e.g. mid-quiz). */
export function setClosingConfirmation(enabled: boolean): void {
  if (!supports("6.2")) return;
  const wa = getWebApp();
  if (enabled) wa?.enableClosingConfirmation?.();
  else wa?.disableClosingConfirmation?.();
}

/** A t.me link that opens the bot (and, via /start quiz_<id>, a quiz). */
export function botLink(quizId?: number): string | null {
  if (!BOT_USERNAME) return null;
  return quizId
    ? `https://t.me/${BOT_USERNAME}?start=quiz_${quizId}`
    : `https://t.me/${BOT_USERNAME}`;
}

/** A t.me link that makes the bot send a "join live game" button. */
export function liveGameLink(code: string): string | null {
  return BOT_USERNAME ? `https://t.me/${BOT_USERNAME}?start=live_${code}` : null;
}

export type ShareOutcome = "shared" | "copied" | "failed";

/**
 * Share text + link: Telegram's share sheet inside Telegram, the Web Share
 * API or clipboard in a browser.
 */
export async function share(text: string, link: string | null): Promise<ShareOutcome> {
  const wa = getWebApp();
  if (link && wa?.openTelegramLink && supports("6.1")) {
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    wa.openTelegramLink(url);
    return "shared";
  }
  const full = link ? `${text}\n${link}` : text;
  try {
    if (navigator.share) {
      await navigator.share({ text: full });
      return "shared";
    }
    await navigator.clipboard.writeText(full);
    return "copied";
  } catch (e) {
    // AbortError = the user closed the share sheet; not a failure.
    if (e instanceof DOMException && e.name === "AbortError") return "shared";
    return "failed";
  }
}
