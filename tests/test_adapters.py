import pytest
from backend.adapters.webhook import GenericWebhookAdapter
from backend.adapters.meet import MeetAdapter
from backend.adapters.gmail import GmailAdapter
from backend.adapters.calendar import CalendarAdapter
from backend.api.v2.schemas import CaptureInputType, CaptureSource

def test_generic_webhook_adapter():
    adapter = GenericWebhookAdapter()
    req = adapter.normalize({"test": "data", "source": "n8n"})
    assert req.input_type == CaptureInputType.api_webhook
    assert req.source == CaptureSource.api
    assert "test" in req.content
    assert "data" in req.content

def test_meet_adapter():
    adapter = MeetAdapter()
    req = adapter.normalize({"contact": "Alice", "notes": "Meeting notes here"})
    assert req.input_type == CaptureInputType.meeting_transcript
    assert req.source == CaptureSource.meet_extension
    assert req.hint_contact == "Alice"
    assert req.content == "Meeting notes here"

def test_gmail_adapter():
    adapter = GmailAdapter()
    req = adapter.normalize({
        "subject": "Hello",
        "sender": "bob@example.com",
        "recipients": ["alice@example.com"],
        "body": "Checking in",
        "thread_id": "123"
    })
    assert req.input_type == CaptureInputType.email
    assert req.source == CaptureSource.api
    assert "From: bob@example.com" in req.content
    assert "Subject: Hello" in req.content
    assert "Checking in" in req.content
    assert req.metadata["thread_id"] == "123"

def test_calendar_adapter():
    adapter = CalendarAdapter()
    req = adapter.normalize({
        "title": "Sync",
        "organizer": "charlie@example.com",
        "start": "10:00",
        "end": "10:30"
    })
    assert req.input_type == CaptureInputType.calendar_event
    assert req.source == CaptureSource.api
    assert "Event: Sync" in req.content
    assert "Organizer: charlie@example.com" in req.content

def test_adapter_observability():
    adapter = GenericWebhookAdapter()
    adapter.record_success(50.0)
    adapter.record_success(150.0)
    
    health = adapter.health()
    assert health["total_events"] == 2
    assert health["failed_events"] == 0
    assert health["average_latency_ms"] == 100.0
    assert health["status"] == "healthy"
    
    adapter.record_failure(ValueError("Test error"))
    health = adapter.health()
    assert health["failed_events"] == 1
    assert health["last_error"] == "Test error"
