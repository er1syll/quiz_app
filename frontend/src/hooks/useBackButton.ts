import { useEffect, useLayoutEffect, useRef } from "react";
import { getWebApp, hasNativeBackButton } from "../telegram";

/**
 * Show Telegram's native header back button while `onBack` is set.
 * Returns true when the native button is in use (so the screen can skip
 * drawing its own).
 */
export function useBackButton(onBack: (() => void) | undefined): boolean {
  const native = hasNativeBackButton();
  // Keep the latest handler without re-subscribing on every render.
  const handler = useRef(onBack);
  useLayoutEffect(() => {
    handler.current = onBack;
  });
  const enabled = native && !!onBack;

  useEffect(() => {
    const bb = getWebApp()?.BackButton;
    if (!enabled || !bb) return;
    const click = () => handler.current?.();
    bb.onClick(click);
    bb.show();
    return () => {
      bb.offClick(click);
      bb.hide();
    };
  }, [enabled]);

  return native;
}
