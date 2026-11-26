"""
test_repositories.py — Tests for the Repository layer.

Covers:
- BaseRepository CRUD
- ContactRepository.get_by_email
- ContactRepository.list_by_company
- Tenant isolation (repositories use the client provided, which is JWT-scoped)
"""
import pytest
from unittest.mock import MagicMock
from backend.repositories.base import BaseRepository
from backend.repositories.contacts import ContactRepository


class TestBaseRepository:
    def setup_method(self):
        self.db = MagicMock()
        self.repo = BaseRepository(self.db, "test_table")

    def test_get_by_id_found(self):
        self.db.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[{"id": "abc", "name": "Test"}]
        )
        result = self.repo.get_by_id("abc")
        assert result["id"] == "abc"
        self.db.table.assert_called_with("test_table")
        self.db.table.return_value.select.return_value.eq.return_value.is_.assert_called_once_with(
            "deleted_at", "null"
        )

    def test_get_by_id_not_found(self):
        self.db.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[]
        )
        result = self.repo.get_by_id("missing")
        assert result is None
        self.db.table.return_value.select.return_value.eq.return_value.is_.assert_called_once_with(
            "deleted_at", "null"
        )

    def test_create(self):
        self.db.table.return_value.insert.return_value.execute.return_value = MagicMock(
            data=[{"id": "new-1", "name": "Created"}]
        )
        result = self.repo.create({"name": "Created"})
        assert result["id"] == "new-1"

    def test_create_empty_response(self):
        self.db.table.return_value.insert.return_value.execute.return_value = MagicMock(
            data=[]
        )
        result = self.repo.create({"name": "Nope"})
        assert result == {}

    def test_update(self):
        self.db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[{"id": "abc", "name": "Updated"}]
        )
        result = self.repo.update("abc", {"name": "Updated"})
        assert result["name"] == "Updated"

    def test_delete_success(self):
        self.db.table.return_value.delete.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[{"id": "abc"}]
        )
        assert self.repo.delete("abc") is True

    def test_delete_not_found(self):
        self.db.table.return_value.delete.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[]
        )
        assert self.repo.delete("missing") is False

    def test_list_all_with_search(self):
        mock_chain = MagicMock()
        self.db.table.return_value.select.return_value = mock_chain
        mock_chain.is_.return_value = mock_chain
        mock_chain.ilike.return_value = mock_chain
        mock_chain.order.return_value = mock_chain
        mock_chain.range.return_value = mock_chain
        mock_chain.execute.return_value = MagicMock(data=[{"id": "1"}, {"id": "2"}])

        results = self.repo.list_all(
            search_field="name", search_query="alice"
        )
        assert len(results) == 2
        mock_chain.is_.assert_called_once_with("deleted_at", "null")
        mock_chain.ilike.assert_called_once_with("name", "%alice%")

    def test_list_all_without_search(self):
        mock_chain = MagicMock()
        self.db.table.return_value.select.return_value = mock_chain
        mock_chain.is_.return_value = mock_chain
        mock_chain.order.return_value = mock_chain
        mock_chain.range.return_value = mock_chain
        mock_chain.execute.return_value = MagicMock(data=[])

        results = self.repo.list_all()
        assert results == []
        mock_chain.is_.assert_called_once_with("deleted_at", "null")
        mock_chain.ilike.assert_not_called()


class TestContactRepository:
    def setup_method(self):
        self.db = MagicMock()
        self.repo = ContactRepository(self.db)

    def test_get_by_email_found(self):
        self.db.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[{"id": "c1", "email": "alice@test.com", "canonical_name": "Alice"}]
        )
        result = self.repo.get_by_email("alice@test.com")
        assert result["canonical_name"] == "Alice"
        self.db.table.return_value.select.return_value.eq.return_value.is_.assert_called_once_with(
            "deleted_at", "null"
        )

    def test_get_by_email_not_found(self):
        self.db.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[]
        )
        assert self.repo.get_by_email("nobody@test.com") is None
        self.db.table.return_value.select.return_value.eq.return_value.is_.assert_called_once_with(
            "deleted_at", "null"
        )

    def test_list_by_company(self):
        self.db.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[{"id": "c1"}, {"id": "c2"}]
        )
        results = self.repo.list_by_company("company-xyz")
        assert len(results) == 2
        self.db.table.return_value.select.return_value.eq.return_value.is_.assert_called_once_with(
            "deleted_at", "null"
        )


class TestTenantIsolation:
    """
    Repositories receive a pre-scoped Supabase client (JWT sets RLS context).
    We verify the repository uses the provided client, not a global one.
    """

    def test_different_clients_are_isolated(self):
        db_tenant_a = MagicMock()
        db_tenant_b = MagicMock()

        repo_a = ContactRepository(db_tenant_a)
        repo_b = ContactRepository(db_tenant_b)

        db_tenant_a.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[{"id": "a1"}]
        )
        db_tenant_b.table.return_value.select.return_value.eq.return_value.is_.return_value.execute.return_value = MagicMock(
            data=[{"id": "b1"}]
        )

        result_a = repo_a.get_by_email("shared@test.com")
        result_b = repo_b.get_by_email("shared@test.com")

        assert result_a["id"] == "a1"
        assert result_b["id"] == "b1"
        # Each repo used its own client
        db_tenant_a.table.assert_called()
        db_tenant_b.table.assert_called()
