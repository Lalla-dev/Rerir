"""
conftest.py — Shared pytest fixtures for the Rerir test suite.

Provides mock objects that replace external dependencies (Qdrant, Gemini,
SentenceTransformer) so tests can import `main` and backend modules without
connecting to real services.
"""
import sys
import os
import pytest
from unittest.mock import MagicMock, patch

# ─── Ensure project root is on sys.path ──────────────────────────────────────
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

# ─── Mock heavy dependencies BEFORE any backend import ──────────────────────

_mock_qdrant_instance = MagicMock()
_mock_qdrant_instance.get_collections.return_value = MagicMock(collections=[])

_mock_qdrant_class = MagicMock(return_value=_mock_qdrant_instance)

_mock_model_instance = MagicMock()
_mock_model_instance.encode.return_value = [0.0] * 384

_mock_model_class = MagicMock(return_value=_mock_model_instance)

_mock_google_genai = MagicMock()
_mock_google_genai.GenerativeModel.return_value = MagicMock()
_mock_google_genai.GenerationConfig = MagicMock

# Pre-set environment so Settings doesn't fail
os.environ.setdefault("GEMINI_API_KEY", "test-key-not-real")
os.environ.setdefault("SUPABASE_URL", "https://test.supabase.co")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("RERIR_TOKEN_ENCRYPTION_KEY", "")  # Will be set per-test

# Patch modules before any project import
_patches = {
    "qdrant_client": MagicMock(
        QdrantClient=_mock_qdrant_class,
        models=MagicMock(
            VectorParams=MagicMock(),
            Distance=MagicMock(COSINE="Cosine"),
            PointStruct=MagicMock(),
            PointIdsList=MagicMock(),
        ),
    ),
    "qdrant_client.models": MagicMock(
        VectorParams=MagicMock(),
        Distance=MagicMock(COSINE="Cosine"),
        PointStruct=MagicMock(),
        PointIdsList=MagicMock(),
    ),
    "sentence_transformers": MagicMock(SentenceTransformer=_mock_model_class),
    "google.generativeai": _mock_google_genai,
    "google": MagicMock(generativeai=_mock_google_genai),
}

for mod_name, mock_obj in _patches.items():
    if mod_name not in sys.modules:
        sys.modules[mod_name] = mock_obj


# ─── Fixtures ────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_db():
    """A MagicMock simulating a Supabase Client."""
    db = MagicMock()
    # Default: queries return empty
    db.table.return_value.select.return_value.execute.return_value = MagicMock(data=[])
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
    db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
    db.table.return_value.insert.return_value.execute.return_value = MagicMock(data=[{"id": "test-id-123"}])
    db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
    db.table.return_value.delete.return_value.eq.return_value.execute.return_value = MagicMock(data=[{"id": "deleted"}])
    db.table.return_value.select.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(data=[])
    db.table.return_value.select.return_value.ilike.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(data=[])
    return db


@pytest.fixture
def tenant_id():
    return "tenant-test-001"


@pytest.fixture
def user_id():
    return "user-test-001"
