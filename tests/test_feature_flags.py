"""
test_feature_flags.py — Tests for the feature flag system.

Covers:
- Enabled flag returns True
- Disabled flag returns False
- Missing flag returns default
- DB failure returns default
"""
import pytest
from unittest.mock import MagicMock, patch


class TestFeatureFlags:
    @patch("backend.feature_flags.get_db_client")
    def test_enabled_flag(self, mock_get_db):
        db = MagicMock()
        db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[{"enabled": True}]
        )
        mock_get_db.return_value = db

        from backend.feature_flags import is_feature_enabled
        assert is_feature_enabled("v2_capture_routing") is True

    @patch("backend.feature_flags.get_db_client")
    def test_disabled_flag(self, mock_get_db):
        db = MagicMock()
        db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[{"enabled": False}]
        )
        mock_get_db.return_value = db

        from backend.feature_flags import is_feature_enabled
        assert is_feature_enabled("use_async_jobs") is False

    @patch("backend.feature_flags.get_db_client")
    def test_missing_flag_returns_default_false(self, mock_get_db):
        db = MagicMock()
        db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[]
        )
        mock_get_db.return_value = db

        from backend.feature_flags import is_feature_enabled
        assert is_feature_enabled("nonexistent_flag") is False

    @patch("backend.feature_flags.get_db_client")
    def test_missing_flag_returns_custom_default(self, mock_get_db):
        db = MagicMock()
        db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(
            data=[]
        )
        mock_get_db.return_value = db

        from backend.feature_flags import is_feature_enabled
        assert is_feature_enabled("new_feature", default=True) is True

    @patch("backend.feature_flags.get_db_client")
    def test_db_failure_returns_default(self, mock_get_db):
        mock_get_db.side_effect = Exception("Connection refused")

        from backend.feature_flags import is_feature_enabled
        assert is_feature_enabled("any_flag") is False
        assert is_feature_enabled("any_flag", default=True) is True
