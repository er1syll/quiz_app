"""Tiny in-memory rate limiter.

Sliding window per key (client IP or user id). In-memory is fine because the
app runs as a single process (live games already require that).
"""
import time
from collections import deque
from threading import Lock

from fastapi import HTTPException, Request, status

import config

_hits: dict[str, deque[float]] = {}
_lock = Lock()  # sync endpoints run in a thread pool


def hit(key: str, limit: int, per_seconds: int) -> None:
    """Record one request for `key`; raise 429 if over `limit` per window."""
    if not config.RATE_LIMITS:
        return
    now = time.monotonic()
    with _lock:
        window = _hits.setdefault(key, deque())
        while window and now - window[0] > per_seconds:
            window.popleft()
        if len(window) >= limit:
            retry = int(per_seconds - (now - window[0])) + 1
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"Too many requests. Try again in {retry} seconds.",
                headers={"Retry-After": str(retry)},
            )
        window.append(now)
        if len(_hits) > 50_000:  # forget idle keys now and then
            for k in [k for k, w in _hits.items() if not w]:
                del _hits[k]


def client_ip(request: Request) -> str:
    # Behind Caddy, uvicorn's --proxy-headers fills this from X-Forwarded-For.
    return request.client.host if request.client else "unknown"


def reset() -> None:
    with _lock:
        _hits.clear()
