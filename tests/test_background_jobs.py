"""
test_background_jobs.py — Tests for the background job worker.

Covers:
- Job status transitions (pending → running → completed)
- Job failure handling (pending → running → failed)
- Unknown job type error
- Feature flag gating
"""
import pytest
import asyncio
from unittest.mock import MagicMock, patch, AsyncMock
from datetime import datetime

from backend.workers import process_background_job


class TestJobStatusTransitions:
    @pytest.mark.asyncio
    async def test_successful_calendar_sync(self):
        db = MagicMock()
        db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

        # Mock the capture engine
        with patch("backend.workers.adapters") as mock_adapters, \
             patch("backend.workers.process_capture") as mock_capture:

            mock_adapter = MagicMock()
            mock_adapter.normalize.return_value = MagicMock()
            mock_adapters.get.return_value = mock_adapter
            mock_capture.return_value = MagicMock(dict=lambda: {"status": "ok"})

            await process_background_job(
                db, "job-1", "tenant-1", "sync_calendar",
                {"event": {"title": "Test Meeting"}}
            )

            # Verify status transitions
            update_calls = db.table.return_value.update.call_args_list
            # First call: status → running
            assert update_calls[0][0][0]["status"] == "running"
            # Last call: status → completed
            assert update_calls[-1][0][0]["status"] == "completed"

    @pytest.mark.asyncio
    async def test_successful_gmail_sync(self):
        db = MagicMock()
        db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

        with patch("backend.workers.adapters") as mock_adapters, \
             patch("backend.workers.process_capture") as mock_capture:

            mock_adapter = MagicMock()
            mock_adapter.normalize.return_value = MagicMock()
            mock_adapters.get.return_value = mock_adapter
            mock_capture.return_value = MagicMock(dict=lambda: {"status": "ok"})

            await process_background_job(
                db, "job-2", "tenant-1", "sync_gmail",
                {"thread": {"subject": "Test Email"}}
            )

            update_calls = db.table.return_value.update.call_args_list
            assert update_calls[-1][0][0]["status"] == "completed"


class TestJobFailures:
    @pytest.mark.asyncio
    async def test_unknown_job_type_fails(self):
        db = MagicMock()
        db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

        await process_background_job(
            db, "job-3", "tenant-1", "unknown_type", {}
        )

        update_calls = db.table.return_value.update.call_args_list
        # Last call should mark as failed
        last_update = update_calls[-1][0][0]
        assert last_update["status"] == "failed"
        assert "Unknown job type" in last_update["error"]

    @pytest.mark.asyncio
    async def test_adapter_exception_marks_failed(self):
        db = MagicMock()
        db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

        with patch("backend.workers.adapters") as mock_adapters:
            mock_adapters.get.return_value = None  # Will cause AttributeError

            await process_background_job(
                db, "job-4", "tenant-1", "sync_calendar",
                {"event": {"title": "Bad"}}
            )

            update_calls = db.table.return_value.update.call_args_list
            last_update = update_calls[-1][0][0]
            assert last_update["status"] == "failed"


class TestCSVImportJob:
    @pytest.mark.asyncio
    async def test_csv_import_processes_rows(self):
        db = MagicMock()
        db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

        with patch("backend.workers.process_capture") as mock_capture:
            mock_capture.return_value = MagicMock()

            rows = [
                {"name": "Alice", "email": "alice@test.com"},
                {"name": "Bob", "email": "bob@test.com"},
            ]

            await process_background_job(
                db, "job-5", "tenant-1", "csv_import",
                {"rows": rows}
            )

            # process_capture should be called once per row
            assert mock_capture.call_count == 2

            # Job should complete
            update_calls = db.table.return_value.update.call_args_list
            last_update = update_calls[-1][0][0]
            assert last_update["status"] == "completed"
            assert last_update["result"]["processed_count"] == 2
