import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveState } from "../types/quiz";
import { getToken, liveSocketUrl } from "../api";

export type LiveConnection = "connecting" | "open" | "reconnecting" | "failed";

type ClientMessage =
  | { type: "start" | "reveal" | "next" | "end" }
  | { type: "answer"; option: number };

/**
 * Connect to a live game over WebSocket. The server pushes a full state
 * snapshot after every change; we just keep the latest one.
 *
 * Reconnects with backoff (phones drop sockets when Telegram goes to the
 * background) unless the server rejected us or the game is over.
 */
export function useLiveGame(code: string) {
  const [state, setState] = useState<LiveState | null>(null);
  const [connection, setConnection] = useState<LiveConnection>("connecting");
  const [error, setError] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let finished = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      const ws = new WebSocket(liveSocketUrl(code));
      socket.current = ws;
      ws.onopen = () => {
        // Authenticate in the first message, not the URL (keeps the token out of logs).
        ws.send(JSON.stringify({ type: "auth", token: getToken() }));
      };
      ws.onmessage = (event) => {
        let msg: { type?: string; message?: string; fatal?: boolean; status?: string };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === "state") {
          retries = 0;
          finished = msg.status === "finished";
          setState({ ...(msg as LiveState), received_at: performance.now() });
          setConnection("open");
          setError(null);
        } else if (msg.type === "error") {
          setError(msg.message ?? "Something went wrong");
          if (msg.fatal) {
            stopped = true;
            setConnection("failed");
          }
        }
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (stopped || finished) return;
        setConnection("reconnecting");
        retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retries++));
      };
    }

    connect();

    // Coming back to the app: reconnect right away instead of waiting out the backoff.
    function onVisible() {
      if (document.visibilityState === "visible" && !socket.current && !stopped && !finished) {
        clearTimeout(retryTimer);
        connect();
      }
    }
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
      socket.current?.close();
      socket.current = null;
    };
  }, [code]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  return { state, connection, error, send };
}

/** Seconds left on the current question, ticking locally between snapshots. */
export function useCountdown(state: LiveState | null): number | null {
  const deadline =
    state?.status === "question" && state.time_left_ms != null
      ? state.received_at + state.time_left_ms
      : null;
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(id);
  }, [deadline]);

  if (deadline === null || !state) return null;
  // `now` can be a tick stale right after a new question; never show more than the limit.
  return Math.min(state.question_seconds, Math.max(0, (deadline - now) / 1000));
}
