"""
Rate limiting middleware for Rerir.
Implements per-tenant and per-user token-bucket rate limiting.
Configuration is driven by RERIR_ENV environment variable.
"""
import os
import time
import logging
from collections import defaultdict
from threading import Lock
from fastapi import Request, HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

logger = logging.getLogger("rerir.ratelimit")

# ── Configuration per environment ─────────────────────────────────────────────

RATE_LIMIT_CONFIGS = {
    "development": {
        "requests_per_minute": 120,
        "burst_size": 30,
        "ai_requests_per_minute": 30,
        "ai_burst_size": 10,
    },
    "staging": {
        "requests_per_minute": 60,
        "burst_size": 20,
        "ai_requests_per_minute": 20,
        "ai_burst_size": 5,
    },
    "production": {
        "requests_per_minute": 60,
        "burst_size": 15,
        "ai_requests_per_minute": 10,
        "ai_burst_size": 3,
    },
}

# Paths that hit Gemini and should be tightly limited
AI_PATHS = {
    "/api/v2/capture",
    "/api/v2/capture/",
    "/meeting/process",
}

# Paths that should never be rate limited
EXEMPT_PATHS = {"/live", "/ready", "/health"}


class TokenBucket:
    """Thread-safe token bucket for one identity (tenant or user)."""

    def __init__(self, rate: float, burst: int):
        self.rate = rate           # tokens per second
        self.burst = burst         # max tokens
        self.tokens = float(burst)
        self.last_refill = time.monotonic()
        self.lock = Lock()

    def consume(self) -> bool:
        with self.lock:
            now = time.monotonic()
            elapsed = now - self.last_refill
            self.tokens = min(self.burst, self.tokens + elapsed * self.rate)
            self.last_refill = now
            if self.tokens >= 1.0:
                self.tokens -= 1.0
                return True
            return False


class RateLimiter:
    """Manages per-identity buckets for standard and AI routes."""

    def __init__(self, config: dict):
        self.config = config
        self._buckets: dict[str, TokenBucket] = {}
        self._ai_buckets: dict[str, TokenBucket] = {}
        self._lock = Lock()

    def _get_bucket(self, identity: str, is_ai: bool) -> TokenBucket:
        store = self._ai_buckets if is_ai else self._buckets
        with self._lock:
            if identity not in store:
                if is_ai:
                    rate = self.config["ai_requests_per_minute"] / 60.0
                    burst = self.config["ai_burst_size"]
                else:
                    rate = self.config["requests_per_minute"] / 60.0
                    burst = self.config["burst_size"]
                store[identity] = TokenBucket(rate, burst)
            return store[identity]

    def check(self, identity: str, is_ai: bool) -> bool:
        bucket = self._get_bucket(identity, is_ai)
        return bucket.consume()


def _get_rate_limiter() -> RateLimiter:
    env = os.getenv("RERIR_ENV", "development")
    config = RATE_LIMIT_CONFIGS.get(env, RATE_LIMIT_CONFIGS["development"])
    return RateLimiter(config)


# Module-level singleton, lazily created
_limiter: RateLimiter | None = None


def get_limiter() -> RateLimiter:
    global _limiter
    if _limiter is None:
        _limiter = _get_rate_limiter()
    return _limiter


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # Skip health checks
        if path in EXEMPT_PATHS:
            return await call_next(request)

        # Extract identity from Authorization header or X-API-Key
        identity = "anonymous"
        auth_header = request.headers.get("authorization", "")
        if auth_header.startswith("Bearer "):
            # Use a hash of the token so we never store the raw JWT in memory
            import hashlib
            identity = hashlib.sha256(auth_header[7:].encode()).hexdigest()[:16]
        elif request.headers.get("x-api-key"):
            import hashlib
            identity = "apikey:" + hashlib.sha256(
                request.headers["x-api-key"].encode()
            ).hexdigest()[:16]

        is_ai = any(path.startswith(p) for p in AI_PATHS)
        limiter = get_limiter()

        if not limiter.check(identity, is_ai):
            env = os.getenv("RERIR_ENV", "development")
            config = RATE_LIMIT_CONFIGS.get(env, RATE_LIMIT_CONFIGS["development"])
            limit = config["ai_requests_per_minute"] if is_ai else config["requests_per_minute"]

            logger.warning(f"Rate limit exceeded for {identity} on {path}")
            return JSONResponse(
                status_code=429,
                content={
                    "error": "Rate limit exceeded",
                    "detail": f"Maximum {limit} requests per minute. Please retry shortly.",
                    "retry_after_seconds": 60,
                },
                headers={"Retry-After": "60"},
            )

        return await call_next(request)
