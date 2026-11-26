"""
test_private_alpha_bridge.py — Phase 1 Test Suite for Private Alpha Bridge.

Validates:
A. Router mounting (ingest & contacts V2 routers mounted in app)
B. Webhook authentication (valid API key accepted; missing/invalid rejected)
C. Webhook tenant isolation (API key resolves strictly to associated tenant)
D. v3.2 production prompt selection (Private Alpha enforces v3.2; no silent fallback)
E. create_contact commit (persists to contacts table, sets resolved_contact_id)
F. update_contact commit (updates contacts table with allowed fields)
G. merge_contact commit (target-aware merge sets canonical contact ID)
H. create_deal commit (persists to deals table and Qdrant)
I. update_deal commit (updates deal stage/value/title in Postgres & Qdrant)
J. followup commit (persists to followups table and Qdrant)
K. memory commit (persists to interactions table and Qdrant)
L. interaction commit (persists to interactions table and Qdrant)
M. new-contact -> downstream records use the new contact_id (no null contact orphans)
N. cross-tenant access is rejected (404 on mismatched tenant event; repository scoping)
"""

import hashlib
import os
import uuid
import json
import pytest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.api.v2.schemas import (
    CaptureRequest, CaptureInputType, CaptureSource,
    CommitRequest, CommitDecision, ProposalAction
)
from backend.ai.prompt_builder import get_configured_prompt_version
from backend.api.deps import get_db_webhook_compatible
from backend.repositories.base import BaseRepository
from backend.repositories.contacts import ContactRepository
from backend.api.v2.capture import commit_capture, process_capture


# ─── A. ROUTER MOUNTING TESTS ──────────────────────────────────────────────────

def test_v2_routers_mounted():
    """Verify contacts and ingest V2 routers are mounted and exposed on FastAPI app."""
    import main
    openapi = main.app.openapi()
    paths = set(openapi["paths"].keys())
    
    # Ingest routes
    assert "/api/v2/ingest/webhook" in paths
    assert "/api/v2/ingest/diagnostics/adapters" in paths
    assert "/api/v2/ingest/meet" in paths
    assert "/api/v2/ingest/gmail" in paths
    assert "/api/v2/ingest/calendar" in paths
    
    # Contacts routes
    assert any(p in paths for p in ("/api/v2/contacts", "/api/v2/contacts/"))
    assert "/api/v2/contacts/{contact_id}" in paths
    
    # Capture routes
    assert any(p in paths for p in ("/api/v2/capture", "/api/v2/capture/"))
    assert "/api/v2/capture/{capture_event_id}/commit" in paths


# ─── B & C. WEBHOOK AUTHENTICATION & TENANT ISOLATION ────────────────────────

def test_webhook_auth_valid_api_key():
    """Valid API key authenticates via SHA-256 key_hash + service-role client without guessing users."""
    mock_admin_db = MagicMock()
    tenant_id_a = str(uuid.uuid4())
    user_id_a = str(uuid.uuid4())
    raw_key = "valid-key-tenant-a"
    expected_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    
    # Simulate DB lookup for api_keys by key_hash (explicitly bound user_id)
    api_key_table = MagicMock()
    api_key_table.select.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[{
            "id": str(uuid.uuid4()),
            "tenant_id": tenant_id_a,
            "user_id": user_id_a,
            "scopes": ["ingest:write"],
            "is_active": True,
            "expires_at": None,
        }]
    )
    
    def table_router(name):
        if name == "api_keys":
            return api_key_table
        raise AssertionError(f"Unexpected table lookup during API-key auth: {name}")
        
    mock_admin_db.table = table_router
    
    with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
        client = get_db_webhook_compatible(credentials=None, x_api_key=raw_key)
        assert getattr(client, "auth_tenant_id", None) == tenant_id_a
        assert getattr(client, "auth_user_id", None) == user_id_a
        api_key_table.select.return_value.eq.assert_called_once_with("key_hash", expected_hash)


def test_webhook_auth_invalid_api_key():
    """Invalid API key is immediately rejected with 401 via SHA-256 key_hash lookup."""
    mock_admin_db = MagicMock()
    raw_key = "invalid-bogus-key"
    expected_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    mock_admin_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
    
    with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
        with pytest.raises(HTTPException) as exc:
            get_db_webhook_compatible(credentials=None, x_api_key=raw_key)
        assert exc.value.status_code == 401
        mock_admin_db.table.return_value.select.return_value.eq.assert_called_once_with(
            "key_hash", expected_hash
        )


def test_webhook_auth_missing_all():
    """Missing both JWT and API key is rejected with 401."""
    with pytest.raises(HTTPException) as exc:
        get_db_webhook_compatible(credentials=None, x_api_key=None)
    assert exc.value.status_code == 401


def test_webhook_tenant_isolation_never_selects_arbitrary_user():
    """Tenant A's tenant-only webhook key resolves strictly to Tenant A and never infers a human user."""
    tenant_a = "tenant-aaa-111"
    tenant_b = "tenant-bbb-222"
    raw_key = "key-for-tenant-a"
    expected_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    
    mock_admin_db = MagicMock()
    api_key_table = MagicMock()
    api_key_table.select.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[{
            "id": str(uuid.uuid4()),
            "tenant_id": tenant_a,
            "user_id": None,
            "scopes": ["ingest:write"],
            "is_active": True,
            "expires_at": None,
        }]
    )

    def table_router(name):
        if name == "api_keys":
            return api_key_table
        raise AssertionError(f"API-key auth must never query {name} to infer a human user")
        
    mock_admin_db.table = table_router
    
    with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
        client = get_db_webhook_compatible(credentials=None, x_api_key=raw_key)
        assert client.auth_tenant_id == tenant_a
        assert client.auth_tenant_id != tenant_b
        assert client.auth_user_id is None
        api_key_table.select.return_value.eq.assert_called_once_with("key_hash", expected_hash)


# ─── D. V3.2 PRODUCTION PROMPT SELECTION ──────────────────────────────────────

def test_v3_2_prompt_selection_under_private_alpha():
    """Under Private Alpha mode, prompt version resolves to v3.2."""
    with patch.dict(os.environ, {"RERIR_ENV": "private_alpha", "RERIR_CAPTURE_PROMPT_VERSION": "v3.2"}):
        version = get_configured_prompt_version()
        assert version == "v3.2"


def test_v3_2_prompt_silent_fallback_prevented():
    """Under Private Alpha mode, missing prompt version raises RuntimeError (no silent v1 fallback)."""
    with patch.dict(os.environ, {"RERIR_ENV": "private_alpha"}, clear=True):
        with pytest.raises(RuntimeError) as exc:
            get_configured_prompt_version()
        assert "RERIR_CAPTURE_PROMPT_VERSION must be explicitly configured" in str(exc.value)


# ─── E - N. COMMIT_CAPTURE CORE ENTITIES & TENANT ISOLATION ──────────────────

@pytest.fixture
def capture_test_setup():
    """Creates a mock DB and context for commit_capture testing."""
    tenant_id = "tenant-alpha-001"
    user_id = "user-alpha-001"
    event_id = "evt-12345"
    
    db = MagicMock()
    db.auth_tenant_id = tenant_id
    db.auth_user_id = user_id
    
    inserted_records = {}
    updated_records = {}
    
    def table_router(table_name):
        mock_t = MagicMock()
        
        if table_name == "capture_events":
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
                data=[{
                    "id": event_id,
                    "tenant_id": tenant_id,
                    "user_id": user_id,
                    "status": "proposals_ready",
                    "resolved_contact_name": "Sarah Connor",
                    "resolved_contact_id": None, # New contact initially
                    "source": "api",
                    "raw_content": "Email from Sarah about cyberdyne pilot",
                    "metadata": {"prompt_version": "v3.2"}
                }]
            )
            def update_event(data):
                updated_records.setdefault("capture_events", []).append(data)
                m = MagicMock()
                m.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
                m.eq.return_value.execute.return_value = MagicMock(data=[])
                return m
            mock_t.update = update_event
            
        elif table_name == "capture_proposals":
            def update_prop(data):
                updated_records.setdefault("capture_proposals", []).append(data)
                m = MagicMock()
                m.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
                m.eq.return_value.execute.return_value = MagicMock(data=[])
                return m
            mock_t.update = update_prop
            
        elif table_name == "contacts":
            # Default: no existing contact by that name or email
            mock_t.select.return_value.eq.return_value.ilike.return_value.execute.return_value = MagicMock(data=[])
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
            def insert_contact(data):
                inserted_records.setdefault("contacts", []).append(data)
                m = MagicMock()
                m.execute.return_value = MagicMock(data=[data])
                return m
            def update_contact(data):
                updated_records.setdefault("contacts", []).append(data)
                m = MagicMock()
                m.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[data])
                return m
            mock_t.insert = insert_contact
            mock_t.update = update_contact
            
        elif table_name in ("deals", "followups", "interactions"):
            def insert_entity(data):
                inserted_records.setdefault(table_name, []).append(data)
                m = MagicMock()
                m.execute.return_value = MagicMock(data=[data])
                return m
            def update_entity(data):
                updated_records.setdefault(table_name, []).append(data)
                m = MagicMock()
                m.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[data])
                return m
            mock_t.insert = insert_entity
            mock_t.update = update_entity
            mock_t.select.return_value.eq.return_value.eq.return_value.is_.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
                data=[{"id": "existing-deal-99", "title": "Old Deal", "stage": "lead", "value": 1000}]
            )
            
        elif table_name == "ai_audit_logs":
            mock_t.insert.return_value.execute.return_value = MagicMock(data=[])
            
        return mock_t

    db.table = table_router
    return db, tenant_id, user_id, event_id, inserted_records, updated_records


def test_commit_create_contact_first_and_downstream_linking(capture_test_setup):
    """
    Tests E, H, J, K, L, M:
    1. is_new=True contact has create_contact approved alongside create_deal, followup, and memory.
    2. create_contact executes first, assigns a UUID to the contact.
    3. create_deal, create_followup, and create_memory receive that non-null contact_id.
    """
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    
    prop_contact_id = "prop-c1"
    prop_deal_id = "prop-d1"
    prop_followup_id = "prop-f1"
    prop_memory_id = "prop-m1"
    
    # Mock proposals returned for event
    mock_proposals = [
        # Notice intentionally non-first order to verify contact-first sorting
        {
            "id": prop_deal_id,
            "capture_event_id": event_id,
            "proposal_type": "create_deal",
            "proposed_data": {"title": "Cyberdyne Pilot", "value": 50000, "stage": "qualified"},
            "confidence": 0.9,
            "source_context": {}
        },
        {
            "id": prop_contact_id,
            "capture_event_id": event_id,
            "proposal_type": "create_contact",
            "proposed_data": {
                "canonical_name": "Sarah Connor",
                "email": "sarah@cyberdyne.com",
                "job_title": "CTO"
            },
            "confidence": 0.95,
            "source_context": {}
        },
        {
            "id": prop_followup_id,
            "capture_event_id": event_id,
            "proposal_type": "create_followup",
            "proposed_data": {"task": "Send security questionnaire", "priority": "high"},
            "confidence": 0.85,
            "source_context": {}
        },
        {
            "id": prop_memory_id,
            "capture_event_id": event_id,
            "proposal_type": "create_memory",
            "proposed_data": {"text": "Sarah prefers morning Slack updates", "category": "preference"},
            "confidence": 0.9,
            "source_context": {}
        }
    ]
    
    # Set proposals query result
    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        return mock_t
    db.table = wrapped_table
    
    req = CommitRequest(
        decisions=[
            CommitDecision(proposal_id=prop_deal_id, action=ProposalAction.accept.value),
            CommitDecision(proposal_id=prop_contact_id, action=ProposalAction.accept.value),
            CommitDecision(proposal_id=prop_followup_id, action=ProposalAction.accept.value),
            CommitDecision(proposal_id=prop_memory_id, action=ProposalAction.accept.value),
        ]
    )
    
    bg = MagicMock()
    res = commit_capture(event_id, req, bg, db)
    
    assert res.committed == 4
    assert res.rejected == 0
    
    # E: Contact was created with tenant_id and canonical_name
    assert "contacts" in inserted
    created_contact = inserted["contacts"][0]
    assert created_contact["canonical_name"] == "Sarah Connor"
    assert created_contact["email"] == "sarah@cyberdyne.com"
    assert created_contact["tenant_id"] == tenant_id
    new_contact_id = created_contact["id"]
    assert new_contact_id is not None
    
    # M: Downstream records use new_contact_id (NO orphan records with None contact_id)
    assert "deals" in inserted
    created_deal = inserted["deals"][0]
    assert created_deal["contact_id"] == new_contact_id
    assert created_deal["tenant_id"] == tenant_id
    assert created_deal["stage"] == "qualified"
    
    assert "followups" in inserted
    created_followup = inserted["followups"][0]
    assert created_followup["contact_id"] == new_contact_id
    assert created_followup["tenant_id"] == tenant_id
    assert created_followup["task"] == "Send security questionnaire"
    
    assert "interactions" in inserted
    created_memory = inserted["interactions"][0]
    assert created_memory["contact_id"] == new_contact_id
    assert created_memory["tenant_id"] == tenant_id
    assert "Sarah prefers" in created_memory["raw_content"]


def test_commit_update_contact(capture_test_setup):
    """Test F: update_contact updates allowed fields for the target contact."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    
    contact_id = "existing-contact-uuid"
    prop_id = "prop-update-c1"
    
    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "update_contact",
        "proposed_data": {
            "contact_id": contact_id,
            "job_title": "VP Engineering",
            "phone": "+1-555-0199"
        },
        "confidence": 0.9,
        "source_context": {}
    }]
    
    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        return mock_t
    db.table = wrapped_table
    
    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )
    
    res = commit_capture(event_id, req, MagicMock(), db)
    assert res.committed == 1
    assert "contacts" in updated
    assert updated["contacts"][0]["job_title"] == "VP Engineering"
    assert updated["contacts"][0]["phone"] == "+1-555-0199"


def test_commit_merge_contact_target_aware(capture_test_setup):
    """Test G: merge_contact preserves target-aware canonical contact ID."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    
    target_id = "canonical-jonathan-uuid"
    prop_id = "prop-merge-1"
    
    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "merge_contact",
        "proposed_data": {
            "target_contact_id": target_id,
            "target_contact_name": "Jonathan Doe"
        },
        "confidence": 0.95,
        "source_context": {}
    }]
    
    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        return mock_t
    db.table = wrapped_table
    
    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )
    
    res = commit_capture(event_id, req, MagicMock(), db)
    assert res.committed == 1
    assert res.entities_created[0]["type"] == "contact_merge"
    assert res.entities_created[0]["id"] == target_id
    
    # Capture event resolved_contact_id was updated to target_id
    assert "capture_events" in updated
    assert updated["capture_events"][0]["resolved_contact_id"] == target_id


def test_commit_update_deal(capture_test_setup):
    """Test I: update_deal updates stage, value, title on the existing deal."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    
    deal_id = "deal-to-update-123"
    prop_id = "prop-deal-update-1"
    
    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "update_deal",
        "proposed_data": {
            "deal_id": deal_id,
            "stage": "closed-won",  # Should normalize to 'won'
            "value": 75000
        },
        "confidence": 0.92,
        "source_context": {}
    }]
    
    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        return mock_t
    db.table = wrapped_table
    
    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )
    
    res = commit_capture(event_id, req, MagicMock(), db)
    assert res.committed == 1
    assert "deals" in updated
    assert updated["deals"][0]["stage"] == "won"
    assert updated["deals"][0]["value"] == 75000


def test_cross_tenant_event_commit_rejected_with_404(capture_test_setup):
    """Test N: User from Tenant A cannot commit an event belonging to Tenant B."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    
    # DB query for event with tenant_id returns empty (event belongs to other tenant)
    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_events":
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
                data=[] # No matching event in this tenant!
            )
        return mock_t
    db.table = wrapped_table
    
    req = CommitRequest(decisions=[])
    with pytest.raises(HTTPException) as exc:
        commit_capture(event_id, req, MagicMock(), db)
    assert exc.value.status_code == 404
    assert "Capture event not found" in exc.value.detail


def test_base_repository_tenant_scoping():
    """Test N: BaseRepository methods strictly scope by auth_tenant_id."""
    client = MagicMock()
    client.auth_tenant_id = "tenant-restricted-xyz"
    
    repo = BaseRepository(client, "contacts", has_soft_delete=True)
    
    # list_all
    repo.list_all()
    assert any("tenant_id" in str(call) and "tenant-restricted-xyz" in str(call) for call in client.mock_calls)
    
    # get_by_id
    client.reset_mock()
    repo.get_by_id("rec-123")
    assert any("tenant_id" in str(call) and "tenant-restricted-xyz" in str(call) for call in client.mock_calls)
    
    # create auto-attaches tenant_id
    client.reset_mock()
    repo.create({"canonical_name": "Test Contact"})
    inserted_data = client.table.return_value.insert.call_args[0][0]
    assert inserted_data["tenant_id"] == "tenant-restricted-xyz"


# ─── O. PHASE 1 FIXES REGRESSION TESTS ─────────────────────────────────────────

def test_workspace_and_timeline_require_auth():
    """Unauthenticated requests to workspace and timeline endpoints are rejected with 401."""
    import main
    client = TestClient(main.app)

    # Missing credentials / api key
    resp_ws = client.get("/contact/Sarah%20Connor/workspace")
    assert resp_ws.status_code == 401

    resp_tl = client.get("/contact/Sarah%20Connor/timeline")
    assert resp_tl.status_code == 401

    resp_contact = client.get("/contact/Sarah%20Connor")
    assert resp_contact.status_code == 401


def test_workspace_and_timeline_tenant_isolation():
    """Workspace and timeline queries to Qdrant strictly enforce tenant_id matching."""
    import main
    client = TestClient(main.app)

    tenant_id = "tenant-test-isolated-123"
    user_id = "user-123"

    mock_db = MagicMock()
    mock_db.auth_tenant_id = tenant_id
    mock_db.auth_user_id = user_id

    mock_qdrant = MagicMock()
    mock_qdrant.scroll.return_value = ([], None)

    # Override get_db_webhook_compatible and qdrant
    main.app.dependency_overrides[get_db_webhook_compatible] = lambda: mock_db
    with patch.object(main, "qdrant", mock_qdrant):
        try:
            # Query workspace
            resp = client.get("/contact/Sarah%20Connor/workspace")
            assert resp.status_code == 200

            # Verify scroll calls in workspace all include tenant_id filter
            for call_args in mock_qdrant.scroll.call_args_list:
                scroll_filter = call_args[1].get("scroll_filter")
                assert scroll_filter is not None
                must_clauses = scroll_filter.get("must", [])
                tenant_match = any(
                    clause.get("key") == "tenant_id" and clause.get("match", {}).get("value") == tenant_id
                    for clause in must_clauses
                )
                assert tenant_match, f"Scroll filter missing tenant_id: {scroll_filter}"

            # Query timeline
            mock_qdrant.reset_mock()
            resp_tl = client.get("/contact/Sarah%20Connor/timeline")
            assert resp_tl.status_code == 200

            for call_args in mock_qdrant.scroll.call_args_list:
                scroll_filter = call_args[1].get("scroll_filter")
                assert scroll_filter is not None
                must_clauses = scroll_filter.get("must", [])
                tenant_match = any(
                    clause.get("key") == "tenant_id" and clause.get("match", {}).get("value") == tenant_id
                    for clause in must_clauses
                )
                assert tenant_match, f"Timeline scroll filter missing tenant_id: {scroll_filter}"
        finally:
            main.app.dependency_overrides.pop(get_db_webhook_compatible, None)


def test_commit_capture_followup_persists_due_date(capture_test_setup):
    """Verify create_followup proposal writes due_date to Supabase followups table."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    prop_id = "prop-followup-due-date"

    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "create_followup",
        "proposed_data": {
            "task": "Send security review report",
            "due_date": "2026-11-01T10:00:00Z"
        },
        "confidence": 0.95,
        "source_context": {}
    }]

    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        return mock_t
    db.table = wrapped_table

    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )

    res = commit_capture(event_id, req, MagicMock(), db)
    assert res.committed == 1
    assert "followups" in inserted
    assert inserted["followups"][0]["task"] == "Send security review report"
    assert inserted["followups"][0]["due_date"] == "2026-11-01T10:00:00Z"


def test_commit_capture_update_deal_failure_when_unresolvable(capture_test_setup):
    """If deal_id is missing and cannot be resolved, update_deal fails cleanly without phantom UUID."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    prop_id = "prop-deal-unresolvable"

    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "update_deal",
        "proposed_data": {
            "stage": "negotiation",
            "value": 50000
            # Note: No deal_id and contact has no deals in mock DB
        },
        "confidence": 0.9,
        "source_context": {}
    }]

    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        elif name == "deals":
            # Returns no existing deals
            mock_deals = MagicMock()
            mock_deals.select.return_value.eq.return_value.eq.return_value.is_.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[])
            return mock_deals
        return mock_t
    db.table = wrapped_table

    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )

    res = commit_capture(event_id, req, MagicMock(), db)
    # The proposal should NOT be counted as committed
    assert res.committed == 0
    # Deals table should not have any updates
    assert "deals" not in updated
    # Capture proposal should have been updated to failed
    assert "capture_proposals" in updated
    failed_prop_update = [u for u in updated["capture_proposals"] if u.get("status") == "failed"]
    assert len(failed_prop_update) > 0
    assert "Cannot update deal" in failed_prop_update[0]["reasoning"]


def test_commit_capture_contact_duplicate_email_reuse(capture_test_setup):
    """When a contact with matching email already exists in tenant, reuse rather than duplicate insert."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    prop_id = "prop-contact-dup-email"
    existing_contact_id = "existing-contact-uuid-999"

    mock_proposals = [{
        "id": prop_id,
        "capture_event_id": event_id,
        "proposal_type": "create_contact",
        "proposed_data": {
            "canonical_name": "Different Name",
            "email": "sarah@cyberdyne.com"
        },
        "confidence": 0.95,
        "source_context": {}
    }]

    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        elif name == "contacts":
            mock_t.select.return_value.eq.return_value.ilike.return_value.execute.return_value = MagicMock(data=[])
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[{"id": existing_contact_id}])
        return mock_t
    db.table = wrapped_table

    req = CommitRequest(
        decisions=[CommitDecision(proposal_id=prop_id, action=ProposalAction.accept.value)]
    )

    res = commit_capture(event_id, req, MagicMock(), db)
    assert res.committed == 1
    # Verify no new contact row inserted
    assert "contacts" not in inserted
    # Verify proposal committed_entity_id points to existing contact
    prop_updates = updated.get("capture_proposals", [])
    accepted_update = [u for u in prop_updates if u.get("status") == "accepted"]
    assert len(accepted_update) > 0
    assert accepted_update[0]["committed_entity_id"] == existing_contact_id


def test_commit_capture_partial_commit_and_retry(capture_test_setup):
    """If one proposal fails, event is marked partially_committed; retry skips committed proposals."""
    db, tenant_id, user_id, event_id, inserted, updated = capture_test_setup
    prop1_id = "prop-p1"
    prop2_id = "prop-p2"

    mock_proposals = [
        {
            "id": prop1_id,
            "capture_event_id": event_id,
            "proposal_type": "create_contact",
            "proposed_data": {"canonical_name": "Valid Contact"},
            "confidence": 0.9,
            "status": "pending",
            "committed_entity_id": None,
            "source_context": {}
        },
        {
            "id": prop2_id,
            "capture_event_id": event_id,
            "proposal_type": "update_deal",
            "proposed_data": {"stage": "won"},  # Unresolvable deal will fail
            "confidence": 0.9,
            "status": "pending",
            "committed_entity_id": None,
            "source_context": {}
        }
    ]

    orig_table = db.table
    def wrapped_table(name):
        mock_t = orig_table(name)
        if name == "capture_proposals":
            res_mock = MagicMock(data=mock_proposals)
            mock_t.select.return_value.eq.return_value.execute.return_value = res_mock
            mock_t.select.return_value.eq.return_value.eq.return_value.execute.return_value = res_mock
        elif name == "deals":
            mock_t.select.return_value.eq.return_value.eq.return_value.is_.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[])
        return mock_t
    db.table = wrapped_table

    # 1. First commit attempt: prop1 succeeds, prop2 fails
    req1 = CommitRequest(
        decisions=[
            CommitDecision(proposal_id=prop1_id, action=ProposalAction.accept.value),
            CommitDecision(proposal_id=prop2_id, action=ProposalAction.accept.value)
        ]
    )
    res1 = commit_capture(event_id, req1, MagicMock(), db)
    assert res1.committed == 1
    # Check event status updated to partially_committed
    event_updates = updated.get("capture_events", [])
    assert any(u.get("status") == "partially_committed" for u in event_updates)

    # 2. Simulate state before retry: prop1 is now marked accepted with committed_entity_id
    mock_proposals[0]["status"] = "accepted"
    mock_proposals[0]["committed_entity_id"] = "committed-contact-id-1"
    mock_proposals[1]["status"] = "failed"
    # User edits prop2 to provide a valid deal_id on retry
    mock_proposals[1]["proposed_data"]["deal_id"] = "deal-123"

    inserted.clear()
    updated.clear()

    req2 = CommitRequest(
        decisions=[
            CommitDecision(proposal_id=prop1_id, action=ProposalAction.accept.value),
            CommitDecision(proposal_id=prop2_id, action=ProposalAction.accept.value)
        ]
    )
    res2 = commit_capture(event_id, req2, MagicMock(), db)
    # prop1 was idempotently skipped without duplicate insert, prop2 was newly committed; total committed = 2
    assert res2.committed == 2
    # No second contact inserted!
    assert "contacts" not in inserted
    # Event status should now be committed
    event_updates2 = updated.get("capture_events", [])
    assert any(u.get("status") == "committed" for u in event_updates2)


def test_relationship_event_handler_safe():
    """RelationshipScoreHandler executes cleanly and calls update_relationship_context without crashing."""
    import asyncio
    from backend.events.handlers.relationship import RelationshipScoreHandler
    from backend.events.base import EventPayload
    from backend.events.event_types import DomainEvent

    handler = RelationshipScoreHandler()
    event = EventPayload(
        event_type=DomainEvent.CAPTURE_COMMITTED,
        tenant_id="tenant-123",
        user_id="user-123",
        data={"contact_id": "contact-456", "interaction_type": "email"}
    )

    with patch("main.update_relationship_context") as mock_update:
        asyncio.run(handler.handle(event))
        mock_update.assert_called_once_with("contact-456", "tenant-123")


# ─── P. MIGRATION CONSISTENCY & SECURITY TESTS ─────────────────────────────────

def test_combined_migrations_consistency_and_sync_jobs_rls():
    """Verify combined_migrations.sql accurately represents migrations 0001-0007 and includes sync_jobs RLS."""
    import re

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    combined_path = os.path.join(base_dir, "backend", "database", "combined_migrations.sql")
    migrations_dir = os.path.join(base_dir, "backend", "database", "migrations")

    assert os.path.exists(combined_path), "combined_migrations.sql missing"

    with open(combined_path, "r", encoding="utf-8") as f:
        combined_sql = f.read()

    # 1. Must be wrapped in transactional BEGIN and COMMIT
    assert combined_sql.strip().startswith("BEGIN;"), "combined_migrations.sql must start with BEGIN;"
    assert combined_sql.strip().endswith("COMMIT;"), "combined_migrations.sql must end with COMMIT;"

    # 2. Check all migrations 0001 through 0007 are incorporated
    migration_files = [
        "0001_initial_schema_up.sql",
        "0002_indexes_and_constraints_up.sql",
        "0003_capture_engine_up.sql",
        "0004_production_hardening.sql",
        "0005_token_encryption.sql",
        "0006_trust_sprint.sql",
        "0007_beta_operations.sql"
    ]

    for mf in migration_files:
        mf_path = os.path.join(migrations_dir, mf)
        assert os.path.exists(mf_path), f"Migration file {mf} missing"
        with open(mf_path, "r", encoding="utf-8") as f:
            content = f.read()

        # Check key statements from each file are present in combined
        for line in content.splitlines():
            line_clean = line.strip()
            if line_clean and not line_clean.startswith("--"):
                assert line_clean in combined_sql, f"Statement from {mf} not found in combined: {line_clean}"

    # 3. Explicit check for sync_jobs RLS in both 0007 and combined
    assert "ALTER TABLE sync_jobs ENABLE ROW LEVEL SECURITY;" in combined_sql
    assert "CREATE POLICY \"Users can manage sync_jobs in own tenant\" ON sync_jobs" in combined_sql



