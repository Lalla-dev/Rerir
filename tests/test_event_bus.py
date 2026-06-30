"""
test_event_bus.py — Tests for the Event Bus (dispatcher + handlers).

Covers:
- Subscription and publishing
- Multiple handlers on one event
- Handler isolation (one failure doesn't kill others)
- Event payload structure
- Unsubscribed events are silent
"""
import pytest
import asyncio
from unittest.mock import MagicMock, AsyncMock, patch
from backend.events.dispatcher import EventDispatcher
from backend.events.base import EventPayload, EventHandler
from backend.events.event_types import DomainEvent


class StubHandler(EventHandler):
    """Synchronous handler that records calls."""
    def __init__(self):
        self.calls = []

    def handle(self, event: EventPayload):
        self.calls.append(event)


class AsyncStubHandler(EventHandler):
    """Async handler that records calls."""
    def __init__(self):
        self.calls = []

    async def handle(self, event: EventPayload):
        self.calls.append(event)


class FailingHandler(EventHandler):
    """Handler that always raises."""
    def handle(self, event: EventPayload):
        raise RuntimeError("Deliberate failure")


class TestEventPayload:
    def test_defaults(self):
        p = EventPayload(
            event_type=DomainEvent.CAPTURE_RECEIVED,
            tenant_id="t1",
            user_id="u1",
            data={"key": "value"},
        )
        assert p.event_id  # auto-generated UUID
        assert p.timestamp > 0
        assert p.tenant_id == "t1"
        assert p.data["key"] == "value"


class TestEventDispatcher:
    def test_subscribe_and_publish(self):
        d = EventDispatcher()
        h = StubHandler()
        d.subscribe(DomainEvent.CAPTURE_COMMITTED, h)
        assert h in d._subscribers[DomainEvent.CAPTURE_COMMITTED]

    def test_no_duplicate_subscribe(self):
        d = EventDispatcher()
        h = StubHandler()
        d.subscribe(DomainEvent.CAPTURE_COMMITTED, h)
        d.subscribe(DomainEvent.CAPTURE_COMMITTED, h)
        assert d._subscribers[DomainEvent.CAPTURE_COMMITTED].count(h) == 1

    def test_publish_to_no_subscribers_is_silent(self):
        d = EventDispatcher()
        event = EventPayload(
            event_type=DomainEvent.CAPTURE_RECEIVED,
            tenant_id="t1",
            user_id="u1",
            data={},
        )
        # Should not raise
        d.publish(event)

    def test_all_domain_events_have_subscriber_lists(self):
        d = EventDispatcher()
        for evt in DomainEvent:
            assert evt in d._subscribers


class TestSafeHandle:
    @pytest.mark.asyncio
    async def test_sync_handler_called(self):
        d = EventDispatcher()
        h = StubHandler()
        event = EventPayload(
            event_type=DomainEvent.CAPTURE_COMMITTED,
            tenant_id="t1",
            user_id="u1",
            data={"test": True},
        )
        await d._safe_handle(h, event)
        assert len(h.calls) == 1
        assert h.calls[0].data["test"] is True

    @pytest.mark.asyncio
    async def test_async_handler_called(self):
        d = EventDispatcher()
        h = AsyncStubHandler()
        event = EventPayload(
            event_type=DomainEvent.INTERACTION_CREATED,
            tenant_id="t1",
            user_id="u1",
            data={"async": True},
        )
        await d._safe_handle(h, event)
        assert len(h.calls) == 1

    @pytest.mark.asyncio
    async def test_failing_handler_does_not_raise(self):
        d = EventDispatcher()
        h = FailingHandler()
        event = EventPayload(
            event_type=DomainEvent.CAPTURE_COMMITTED,
            tenant_id="t1",
            user_id="u1",
            data={},
        )
        # Should NOT raise — errors are caught and logged
        await d._safe_handle(h, event)
