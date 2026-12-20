"""Idempotency-Key support for state-changing requests.

A client that retries a request — a double click, a network retry, a client
that crashed after a timeout — sends the same ``Idempotency-Key`` header. The
first request executes; any later request with the same key and scope receives
the stored response instead of executing again. Replays carry the
``Idempotent-Replayed: true`` header.

Concurrency is enforced by the database, not by process-local locks: the
record is reserved with a unique (scope, key) constraint BEFORE the handler
runs. A concurrent request with the same key loses the insert race and waits
for the winner's stored response, so exactly one execution happens even when
two requests arrive at the same moment.

Only JSON responses are stored, and only when the outcome is not a server
error: a 5xx releases the key so the client may retry. Requests without the
header are untouched.
"""
from __future__ import annotations

import asyncio
import hashlib

from fastapi import Request
from fastapi.responses import JSONResponse, Response
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from core import IdempotencyRecord, SessionLocal, now

MUTATING_METHODS = {"POST", "PATCH", "PUT", "DELETE"}
MAX_STORED_BODY_BYTES = 1_000_000
POLL_INTERVAL_SECONDS = 0.1
POLL_ATTEMPTS = 100  # ~10 seconds waiting for an in-flight request with the same key

_PENDING = (0, "", "application/json")


def _scope(request: Request) -> str:
    """Identity + method + full URL. The session token itself is never stored."""
    session = request.headers.get("x-ferix-session", "")
    identity = hashlib.sha256(session.encode()).hexdigest()[:32] if session else "anonymous"
    client = request.client.host if request.client else "unknown"
    raw = f"{request.method}:{request.url.path}?{request.url.query}:{identity}:{client}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _load(db, scope: str, key: str):
    record = db.get(IdempotencyRecord, (scope, key))
    if record is None:
        return None
    return (record.status, record.body, record.content_type)


def _reserve(db, scope: str, key: str) -> bool:
    """Insert a pending record. False when another request already holds the key."""
    db.add(IdempotencyRecord(scope=scope, key=key, status=0))
    try:
        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        return False


def _finish(db, scope: str, key: str, status: int, body: str, content_type: str) -> None:
    record = db.get(IdempotencyRecord, (scope, key))
    if record is None:
        return
    record.status = status
    record.body = body
    record.content_type = content_type
    record.completed_at = now()
    db.commit()


def _release(db, scope: str, key: str) -> None:
    record = db.get(IdempotencyRecord, (scope, key))
    if record is not None:
        db.delete(record)
        db.commit()


async def idempotency_middleware(request: Request, call_next):
    if request.method not in MUTATING_METHODS:
        return await call_next(request)
    key = (request.headers.get("idempotency-key") or "").strip()
    if not key:
        return await call_next(request)
    if len(key) > 255:
        return JSONResponse({"detail": "Idempotency-Key must be at most 255 characters"}, status_code=422)
    scope = _scope(request)

    async def load():
        return await run_in_threadpool(_load_new, scope, key)

    async def replay(stored) -> Response:
        status, body, content_type = stored
        return Response(content=body, status_code=status, media_type=content_type,
                        headers={"Idempotent-Replayed": "true"})

    async def wait_for_owner():
        for _ in range(POLL_ATTEMPTS):
            await asyncio.sleep(POLL_INTERVAL_SECONDS)
            stored = await load()
            if stored is None or stored[0]:
                return stored
        return _PENDING

    reserved = False
    for _ in range(3):
        stored = await load()
        if stored is not None and stored[0]:
            return await replay(stored)
        if stored is not None:
            # Another request holds this key and is still running: wait for its
            # outcome instead of executing our own.
            stored = await wait_for_owner()
            if stored is not None and stored[0]:
                return await replay(stored)
            if stored is not None:
                return JSONResponse(
                    {"detail": "A request with this Idempotency-Key is still in progress"},
                    status_code=409,
                )
            continue  # The owner failed and released the key; try to reserve it.
        if await run_in_threadpool(_reserve_new, scope, key):
            reserved = True
            break
        # Lost an insert race; loop around and wait on the winner.
    if not reserved:
        return JSONResponse(
            {"detail": "A request with this Idempotency-Key is still in progress"},
            status_code=409,
        )

    try:
        response = await call_next(request)
        body = b"".join([chunk async for chunk in response.body_iterator])
    except Exception:
        await run_in_threadpool(_release_new, scope, key)
        raise

    content_type = response.headers.get("content-type", "")
    cacheable = (
        response.status_code < 500
        and content_type.startswith("application/json")
        and len(body) <= MAX_STORED_BODY_BYTES
    )
    if cacheable:
        await run_in_threadpool(_finish_new, scope, key, response.status_code,
                                body.decode("utf-8", "replace"), content_type)
    else:
        await run_in_threadpool(_release_new, scope, key)

    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    return Response(content=body, status_code=response.status_code, headers=headers)


def _load_new(scope: str, key: str):
    with SessionLocal() as db:
        return _load(db, scope, key)


def _reserve_new(scope: str, key: str) -> bool:
    with SessionLocal() as db:
        return _reserve(db, scope, key)


def _finish_new(scope: str, key: str, status: int, body: str, content_type: str) -> None:
    with SessionLocal() as db:
        _finish(db, scope, key, status, body, content_type)


def _release_new(scope: str, key: str) -> None:
    with SessionLocal() as db:
        _release(db, scope, key)
