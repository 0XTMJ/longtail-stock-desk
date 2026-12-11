"""Async HTTP client with per-host rate limits and retry on 429/5xx.

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).
"""
from __future__ import annotations

import asyncio
import logging
import random
import time
from typing import Any

import httpx

log = logging.getLogger("http")

RETRY_STATUS = {429, 500, 502, 503, 504}


class RateLimiter:
    """Spaces calls at least 1/rps seconds apart (shared across tasks)."""

    def __init__(self, rps: float):
        self.interval = 1.0 / rps if rps > 0 else 0.0
        self._next = 0.0
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            now = time.monotonic()
            if self._next > now:
                await asyncio.sleep(self._next - now)
                now = time.monotonic()
            self._next = max(now, self._next) + self.interval


class Http:
    def __init__(self, user_agent: str, timeout: float = 25.0):
        self.client = httpx.AsyncClient(
            timeout=timeout,
            headers={"User-Agent": user_agent, "Accept": "application/json"},
            follow_redirects=True,
        )
        self.limiters: dict[str, RateLimiter] = {}

    def limit(self, key: str, rps: float) -> None:
        self.limiters[key] = RateLimiter(rps)

    async def request(self, method: str, url: str, *, limiter: str | None = None,
                      retries: int = 4, **kw: Any) -> httpx.Response:
        last_exc: Exception | None = None
        resp: httpx.Response | None = None
        for attempt in range(retries + 1):
            if limiter and limiter in self.limiters:
                await self.limiters[limiter].wait()
            status = None
            try:
                resp = await self.client.request(method, url, **kw)
                status = resp.status_code
                if status not in RETRY_STATUS:
                    return resp
            except httpx.TransportError as e:  # timeouts, resets
                last_exc = e
            if attempt == retries:
                break
            delay = min(90.0, (2 ** attempt) * (6.0 if status == 429 else 1.5)) + random.random()
            if resp is not None and status == 429:
                ra = resp.headers.get("retry-after", "")
                if ra.isdigit():
                    delay = max(delay, float(ra))
            log.warning("retry %s %s status=%s attempt=%d sleep=%.1fs", method, url[:140], status, attempt + 1, delay)
            await asyncio.sleep(delay)
        if resp is not None:
            return resp
        assert last_exc is not None
        raise last_exc

    async def get_json(self, url: str, **kw: Any) -> Any:
        r = await self.request("GET", url, **kw)
        r.raise_for_status()
        return r.json()

    async def post_json(self, url: str, body: Any, **kw: Any) -> Any:
        r = await self.request("POST", url, json=body, **kw)
        r.raise_for_status()
        return r.json()

    async def aclose(self) -> None:
        await self.client.aclose()
