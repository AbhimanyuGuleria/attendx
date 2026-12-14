from __future__ import annotations

import math
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from app.core.config import settings
from app.core.errors import AppError

_lock = threading.Lock()
_buckets: dict[str, deque[float]] = {}


def client_ip(request: Request) -> str:
    """Return the direct peer address.

    A reverse proxy is not trusted implicitly. When deployment adds one, configure
    explicit proxy handling and revisit this function.
    """
    return request.client.host if request.client else "unknown"


def enforce_rate_limit(
    *,
    scope: str,
    key: str,
    limit: int,
    window_seconds: int,
    now: Callable[[], float] = time.monotonic,
) -> None:
    if not settings.rate_limit_enabled or limit <= 0:
        return

    bucket_key = f"{scope}:{key}"
    current = now()
    cutoff = current - window_seconds

    with _lock:
        bucket = _buckets.setdefault(bucket_key, deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, math.ceil(bucket[0] + window_seconds - current))
            raise AppError(
                status_code=429,
                code="RATE_LIMITED",
                message="Too many requests. Retry after the indicated delay.",
                details={"retry_after_seconds": retry_after},
                headers={"Retry-After": str(retry_after)},
            )

        bucket.append(current)


def reset_rate_limits() -> None:
    """Clear in-process buckets. Intended for tests."""
    with _lock:
        _buckets.clear()
