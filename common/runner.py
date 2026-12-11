"""Tiny periodic task runner: each task runs forever on its interval, failures are logged, never fatal.

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Awaitable, Callable

from .db import log_run

log = logging.getLogger("runner")


async def every(pool, name: str, interval_s: float, fn: Callable[[], Awaitable[int | tuple[int, dict]]],
                initial_delay_s: float = 0.0) -> None:
    if initial_delay_s:
        await asyncio.sleep(initial_delay_s)
    while True:
        started = time.monotonic()
        try:
            res = await fn()
            n, detail = (res if isinstance(res, tuple) else (res or 0, None))
            ms = int((time.monotonic() - started) * 1000)
            log.info("task=%s ok n=%s ms=%s", name, n, ms)
            await log_run(pool, name, True, n, ms, None, detail)
        except Exception as e:  # noqa: BLE001
            ms = int((time.monotonic() - started) * 1000)
            log.exception("task=%s failed", name)
            await log_run(pool, name, False, 0, ms, f"{type(e).__name__}: {e}")
        elapsed = time.monotonic() - started
        await asyncio.sleep(max(5.0, interval_s - elapsed))
