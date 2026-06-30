"""
test_rate_limit.py — Tests for the rate limiting middleware.

Covers:
- TokenBucket: basic consumption, refill, burst
- RateLimiter: identity isolation, AI vs standard paths
- Config: dev/staging/prod differences
- Exempt paths
"""
import time
import pytest
from backend.middleware.rate_limit import (
    TokenBucket,
    RateLimiter,
    RATE_LIMIT_CONFIGS,
    AI_PATHS,
    EXEMPT_PATHS,
)


class TestTokenBucket:
    def test_initial_burst(self):
        bucket = TokenBucket(rate=1.0, burst=5)
        # Should allow burst-many requests immediately
        for _ in range(5):
            assert bucket.consume() is True
        # Next one should fail
        assert bucket.consume() is False

    def test_refill(self):
        bucket = TokenBucket(rate=100.0, burst=1)  # 100 tokens/sec
        assert bucket.consume() is True
        assert bucket.consume() is False
        # Wait for refill
        time.sleep(0.02)  # 20ms at 100/sec = 2 tokens
        assert bucket.consume() is True

    def test_burst_cap(self):
        bucket = TokenBucket(rate=1000.0, burst=3)
        # Drain
        for _ in range(3):
            bucket.consume()
        # Wait long enough to fully refill
        time.sleep(0.1)
        # Should have at most burst=3 tokens, not more
        consumed = 0
        for _ in range(10):
            if bucket.consume():
                consumed += 1
        assert consumed == 3


class TestRateLimiter:
    def test_different_identities_isolated(self):
        config = RATE_LIMIT_CONFIGS["production"]
        limiter = RateLimiter(config)
        # Exhaust identity A
        for _ in range(config["burst_size"]):
            limiter.check("user-a", is_ai=False)
        # Identity B should still have budget
        assert limiter.check("user-b", is_ai=False) is True

    def test_ai_vs_standard_separate_buckets(self):
        config = RATE_LIMIT_CONFIGS["production"]
        limiter = RateLimiter(config)
        # Exhaust AI bucket
        for _ in range(config["ai_burst_size"]):
            limiter.check("user-x", is_ai=True)
        # Standard bucket should still work
        assert limiter.check("user-x", is_ai=False) is True

    def test_ai_tighter_than_standard(self):
        for env_name, config in RATE_LIMIT_CONFIGS.items():
            assert config["ai_requests_per_minute"] <= config["requests_per_minute"], (
                f"{env_name}: AI limit should be <= standard limit"
            )
            assert config["ai_burst_size"] <= config["burst_size"], (
                f"{env_name}: AI burst should be <= standard burst"
            )


class TestConfigs:
    def test_all_environments_present(self):
        assert "development" in RATE_LIMIT_CONFIGS
        assert "staging" in RATE_LIMIT_CONFIGS
        assert "production" in RATE_LIMIT_CONFIGS

    def test_production_most_restrictive(self):
        prod = RATE_LIMIT_CONFIGS["production"]
        dev = RATE_LIMIT_CONFIGS["development"]
        assert prod["requests_per_minute"] <= dev["requests_per_minute"]
        assert prod["ai_requests_per_minute"] <= dev["ai_requests_per_minute"]

    def test_required_keys(self):
        for env_name, config in RATE_LIMIT_CONFIGS.items():
            assert "requests_per_minute" in config
            assert "burst_size" in config
            assert "ai_requests_per_minute" in config
            assert "ai_burst_size" in config


class TestExemptions:
    def test_health_paths_exempt(self):
        assert "/health" in EXEMPT_PATHS
        assert "/live" in EXEMPT_PATHS
        assert "/ready" in EXEMPT_PATHS

    def test_ai_paths_include_capture(self):
        assert any("/api/v2/capture" in p for p in AI_PATHS)
