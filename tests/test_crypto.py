"""
test_crypto.py — Tests for backend.crypto (AES-256-GCM token encryption).

Covers:
- Encrypt / decrypt round-trip
- Wrong key fails decryption
- Missing env var raises RuntimeError
- Key rotation
- Different plaintexts produce different ciphertexts
- Tampered ciphertext is rejected
"""
import os
import base64
import secrets
import pytest


def _make_key() -> str:
    """Generate a valid base64-encoded 32-byte key."""
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()


@pytest.fixture(autouse=True)
def set_encryption_key(monkeypatch):
    """Ensure every test has a valid encryption key by default."""
    monkeypatch.setenv("RERIR_TOKEN_ENCRYPTION_KEY", _make_key())


class TestEncryptDecrypt:
    def test_round_trip(self):
        from backend.crypto import encrypt_token, decrypt_token
        plaintext = "ya29.a0ARrdaM_super_secret_refresh_token"
        encrypted = encrypt_token(plaintext)
        assert encrypted != plaintext
        assert decrypt_token(encrypted) == plaintext

    def test_different_plaintexts_differ(self):
        from backend.crypto import encrypt_token
        a = encrypt_token("token_a")
        b = encrypt_token("token_b")
        assert a != b

    def test_same_plaintext_produces_different_ciphertexts(self):
        """Each encryption uses a fresh nonce, so identical inputs diverge."""
        from backend.crypto import encrypt_token
        a = encrypt_token("same")
        b = encrypt_token("same")
        assert a != b  # nonce is random

    def test_empty_string(self):
        from backend.crypto import encrypt_token, decrypt_token
        enc = encrypt_token("")
        assert decrypt_token(enc) == ""

    def test_unicode(self):
        from backend.crypto import encrypt_token, decrypt_token
        text = "tökéñ_with_üñicödé_🔑"
        assert decrypt_token(encrypt_token(text)) == text


class TestWrongKey:
    def test_decrypt_with_wrong_key_fails(self, monkeypatch):
        from backend.crypto import encrypt_token, decrypt_token
        encrypted = encrypt_token("secret")
        # Change the key
        monkeypatch.setenv("RERIR_TOKEN_ENCRYPTION_KEY", _make_key())
        # Reimport to pick up new key — but since _get_encryption_key reads env
        # on every call, it should just fail
        with pytest.raises(Exception):  # InvalidTag from cryptography
            decrypt_token(encrypted)

    def test_tampered_ciphertext_fails(self):
        from backend.crypto import encrypt_token, decrypt_token
        encrypted = encrypt_token("secret")
        # Flip a byte in the middle
        raw = bytearray(base64.urlsafe_b64decode(encrypted))
        raw[len(raw) // 2] ^= 0xFF
        tampered = base64.urlsafe_b64encode(bytes(raw)).decode()
        with pytest.raises(Exception):
            decrypt_token(tampered)


class TestMissingKey:
    def test_raises_without_env(self, monkeypatch):
        monkeypatch.delenv("RERIR_TOKEN_ENCRYPTION_KEY", raising=False)
        from backend.crypto import encrypt_token
        with pytest.raises(RuntimeError, match="RERIR_TOKEN_ENCRYPTION_KEY"):
            encrypt_token("anything")

    def test_raises_with_bad_length_key(self, monkeypatch):
        # 16 bytes instead of 32
        bad_key = base64.urlsafe_b64encode(secrets.token_bytes(16)).decode()
        monkeypatch.setenv("RERIR_TOKEN_ENCRYPTION_KEY", bad_key)
        from backend.crypto import encrypt_token
        with pytest.raises(RuntimeError, match="32 bytes"):
            encrypt_token("anything")


class TestKeyRotation:
    def test_rotate_key(self, monkeypatch):
        from backend.crypto import encrypt_token, decrypt_token, rotate_key
        old_key = _make_key()
        monkeypatch.setenv("RERIR_TOKEN_ENCRYPTION_KEY", old_key)

        plaintext = "original_refresh_token_value"
        encrypted_old = encrypt_token(plaintext)

        # Rotate to a new key
        new_key = _make_key()
        monkeypatch.setenv("RERIR_TOKEN_ENCRYPTION_KEY", new_key)

        encrypted_new = rotate_key(encrypted_old, old_key)

        # The new ciphertext should decrypt with the new key
        assert decrypt_token(encrypted_new) == plaintext

        # The old ciphertext should NOT decrypt with the new key
        with pytest.raises(Exception):
            decrypt_token(encrypted_old)
