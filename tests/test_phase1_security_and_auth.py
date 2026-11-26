"""
Focused Checkpoint 1A security, identity, repository, and bootstrap tests.

Execution is deferred to Checkpoint 1B per project gate rules.
All tests are strictly offline (zero live Supabase, Qdrant, or Gemini calls).
"""
import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from backend.api.deps import (
    get_current_user_from_db,
    get_db,
    get_db_webhook_compatible,
    get_token,
    hash_api_key,
    require_admin,
    require_api_scope,
)
from backend.api.v2.profile import (
    ProfileUpdateRequest,
    complete_onboarding,
    get_profile,
    update_profile,
)
from backend.database.connection import get_service_db_client
from backend.repositories.companies import CompanyRepository
from backend.repositories.deals import DealRepository
from backend.repositories.followups import FollowupRepository
from backend.repositories.interactions import InteractionRepository
from backend.repositories.users import UserRepository
from scripts.bootstrap_private_alpha import bootstrap_api_key, generate_api_key_material


# ─── 1. SERVICE-ROLE CLIENT TESTS ─────────────────────────────────────────────

class TestServiceRoleClient:
    def test_uses_create_client_directly_with_sb_secret_key(self, monkeypatch):
        monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
        monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_dummy_test_value_1234567890")
        mock_client = MagicMock()

        with patch("backend.database.connection.create_client", return_value=mock_client) as mock_cc:
            client = get_service_db_client()
            assert client is mock_client
            mock_cc.assert_called_once_with(
                "https://example.supabase.co",
                "sb_secret_dummy_test_value_1234567890",
            )
            mock_client.postgrest.auth.assert_not_called()

    def test_fails_closed_when_service_role_key_missing(self, monkeypatch):
        monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
        monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
        with pytest.raises(RuntimeError, match="SUPABASE_SERVICE_ROLE_KEY"):
            get_service_db_client()


# ─── 2. FAIL-CLOSED JWT & ADMIN AUTHORIZATION TESTS ───────────────────────────

class TestFailClosedJWTAuth:
    def test_missing_credentials_returns_401(self):
        with pytest.raises(HTTPException) as exc:
            get_token(credentials=None)
        assert exc.value.status_code == 401

    def test_blank_token_returns_401(self):
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="   ")
        with pytest.raises(HTTPException) as exc:
            get_token(credentials=creds)
        assert exc.value.status_code == 401

    @pytest.mark.parametrize(
        "bad_token,auth_error",
        [
            ("not-a-jwt", ValueError("Malformed JWT")),
            ("eyJ.expired.sig", RuntimeError("JWT expired")),
            ("eyJ.forged.sig", RuntimeError("Invalid JWT signature")),
        ],
    )
    def test_invalid_expired_forged_jwt_fails_closed_no_demo_admin(self, bad_token, auth_error):
        mock_db = MagicMock()
        mock_db.auth.get_user.side_effect = auth_error

        with patch("backend.api.deps.get_db_client", return_value=mock_db):
            with pytest.raises(HTTPException) as exc:
                get_current_user_from_db(token=bad_token)
            assert exc.value.status_code == 401

            with pytest.raises(HTTPException) as exc_db:
                get_db(token=bad_token)
            assert exc_db.value.status_code == 401

    def test_unprovisioned_user_profile_returns_403_not_swallowed(self):
        mock_db = MagicMock()
        mock_db.auth.get_user.return_value = MagicMock(
            user=MagicMock(id="auth-user-1", email="user@example.com")
        )
        mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
            MagicMock(data=[])
        )

        with patch("backend.api.deps.get_db_client", return_value=mock_db):
            with pytest.raises(HTTPException) as exc:
                get_current_user_from_db(token="valid-jwt-unprovisioned")
            assert exc.value.status_code == 403

    def test_non_admin_user_rejected_by_require_admin(self):
        non_admin = {
            "user_id": "u-1",
            "tenant_id": "t-1",
            "is_admin": False,
        }
        with pytest.raises(HTTPException) as exc:
            require_admin(current_user=non_admin)
        assert exc.value.status_code == 403

    def test_verified_admin_user_allowed(self):
        admin = {
            "user_id": "u-admin",
            "tenant_id": "t-1",
            "is_admin": True,
        }
        assert require_admin(current_user=admin) == admin


# ─── 3. SHA-256 API-KEY & IDENTITY MODEL TESTS ────────────────────────────────

class TestHashedAPIKeyAuth:
    def test_tenant_only_api_key_hashes_and_preserves_null_user_id(self):
        raw_key = "rerir_live_test_secret_abc123"
        expected_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
        tenant_id = str(uuid.uuid4())

        mock_admin_db = MagicMock()
        api_keys_table = MagicMock()
        api_keys_table.select.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[
                {
                    "id": str(uuid.uuid4()),
                    "tenant_id": tenant_id,
                    "user_id": None,
                    "scopes": ["ingest:write"],
                    "is_active": True,
                    "expires_at": None,
                }
            ]
        )

        def table_router(name):
            if name == "api_keys":
                return api_keys_table
            raise AssertionError(f"Unexpected table query during API-key auth: {name}")

        mock_admin_db.table.side_effect = table_router

        with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
            client = get_db_webhook_compatible(credentials=None, x_api_key=raw_key)
            assert client.auth_tenant_id == tenant_id
            assert client.auth_user_id is None
            api_keys_table.select.return_value.eq.assert_called_once_with("key_hash", expected_hash)

    def test_user_bound_api_key_sets_explicit_user_id(self):
        raw_key = "rerir_live_bound_key_456"
        tenant_id = str(uuid.uuid4())
        user_id = str(uuid.uuid4())

        mock_admin_db = MagicMock()
        mock_admin_db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
            MagicMock(
                data=[
                    {
                        "id": str(uuid.uuid4()),
                        "tenant_id": tenant_id,
                        "user_id": user_id,
                        "scopes": ["ingest:write"],
                        "is_active": True,
                        "expires_at": None,
                    }
                ]
            )
        )

        with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
            client = get_db_webhook_compatible(credentials=None, x_api_key=raw_key)
            assert client.auth_tenant_id == tenant_id
            assert client.auth_user_id == user_id

    def test_inactive_or_expired_api_key_rejected_401(self):
        expired_iso = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        for row in (
            {"tenant_id": "t-1", "is_active": False, "expires_at": None},
            {"tenant_id": "t-1", "is_active": True, "expires_at": expired_iso},
        ):
            mock_admin_db = MagicMock()
            mock_admin_db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[row])
            )
            with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
                with pytest.raises(HTTPException) as exc:
                    get_db_webhook_compatible(credentials=None, x_api_key="rerir_live_dead")
                assert exc.value.status_code == 401

    def test_require_api_scope_rejects_missing_scope_403(self):
        mock_admin_db = MagicMock()
        mock_admin_db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
            MagicMock(
                data=[
                    {
                        "id": "k-1",
                        "tenant_id": "t-1",
                        "user_id": None,
                        "scopes": ["read:only"],
                        "is_active": True,
                        "expires_at": None,
                    }
                ]
            )
        )
        dep = require_api_scope("ingest:write")
        with patch("backend.api.deps.get_service_db_client", return_value=mock_admin_db):
            with pytest.raises(HTTPException) as exc:
                dep(x_api_key="rerir_live_readonly")
            assert exc.value.status_code == 403


# ─── 4. REPOSITORY SOFT-DELETE & TENANT-SCOPING TESTS ─────────────────────────

class TestRepositoryHardening:
    def test_company_and_user_repos_disable_soft_delete(self):
        client = MagicMock()
        client.auth_tenant_id = "tenant-123"

        company_repo = CompanyRepository(client)
        user_repo = UserRepository(client)

        assert company_repo.has_soft_delete is False
        assert user_repo.has_soft_delete is False

        company_repo.get_by_id("comp-1")
        assert not any("deleted_at" in str(call) for call in client.mock_calls)

        client.reset_mock()
        company_repo.search_by_name("Acme")
        assert any("tenant_id" in str(call) and "tenant-123" in str(call) for call in client.mock_calls)

        client.reset_mock()
        user_repo.get_by_email("alice@acme.com")
        assert any("tenant_id" in str(call) and "tenant-123" in str(call) for call in client.mock_calls)

    def test_deal_followup_interaction_helpers_apply_tenant_scoping(self):
        for repo_cls, method_name, args in (
            (DealRepository, "list_by_contact", ("c-1",)),
            (DealRepository, "list_by_stage", ("qualified",)),
            (FollowupRepository, "list_by_contact", ("c-1",)),
            (FollowupRepository, "list_open_followups", ()),
            (InteractionRepository, "list_by_contact", ("c-1",)),
            (InteractionRepository, "list_by_type", ("email",)),
        ):
            client = MagicMock()
            client.auth_tenant_id = "tenant-xyz"
            repo = repo_cls(client)
            getattr(repo, method_name)(*args)
            assert any(
                "tenant_id" in str(call) and "tenant-xyz" in str(call)
                for call in client.mock_calls
            ), f"{repo_cls.__name__}.{method_name} missing tenant_id scoping"


# ─── 5. PROFILE & BOOTSTRAP TESTS ─────────────────────────────────────────────

class TestProfileAndBootstrap:
    def test_profile_endpoints_return_and_update_only_allowed_fields(self):
        user = {
            "user_id": "u-1",
            "tenant_id": "t-1",
            "email": "founder@rerir.ai",
            "display_name": "Founder",
            "role": "admin",
            "is_admin": True,
            "has_completed_onboarding": False,
        }
        res = get_profile(current_user=user)
        assert res.user_id == "u-1"
        assert res.tenant_id == "t-1"

        mock_db = MagicMock()
        onboard_res = complete_onboarding(current_user=user, db=mock_db)
        assert onboard_res["has_completed_onboarding"] is True

        updated = update_profile(
            payload=ProfileUpdateRequest(display_name="  Jane Founder  "),
            current_user=user,
            db=mock_db,
        )
        assert updated.display_name == "Jane Founder"

    def test_bootstrap_api_key_persists_only_hash_and_checks_user_tenant(self):
        raw_key, key_hash, key_prefix = generate_api_key_material()
        assert key_hash == hash_api_key(raw_key)
        assert raw_key.startswith(key_prefix)

        tenant_id = str(uuid.uuid4())
        other_tenant_id = str(uuid.uuid4())
        user_id = str(uuid.uuid4())

        mock_db = MagicMock()
        inserted = []

        def table_router(name):
            t = MagicMock()
            if name == "api_keys":
                def _insert(payload):
                    inserted.append(payload)
                    m = MagicMock()
                    m.execute.return_value = MagicMock(data=[{"id": str(uuid.uuid4())}])
                    return m
                t.insert = _insert
            elif name == "users":
                t.select.return_value.eq.return_value.execute.return_value = MagicMock(
                    data=[{"id": user_id, "tenant_id": other_tenant_id}]
                )
            return t

        mock_db.table = table_router

        result = bootstrap_api_key(tenant_id=tenant_id, db=mock_db)
        assert len(inserted) == 1
        assert "key" not in inserted[0]
        assert inserted[0]["key_hash"] == hash_api_key(result["raw_key"])
        assert inserted[0]["user_id"] is None

        # Cross-tenant user_id binding must fail
        with pytest.raises(ValueError, match="does not belong to tenant"):
            bootstrap_api_key(tenant_id=tenant_id, user_id=user_id, db=mock_db)
