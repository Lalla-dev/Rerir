"""
Token encryption module for OAuth refresh tokens.
Uses AES-256-GCM for authenticated encryption.
Key is loaded from RERIR_TOKEN_ENCRYPTION_KEY environment variable.
"""
import os
import base64
import secrets
import logging
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

logger = logging.getLogger("rerir.crypto")

_NONCE_SIZE = 12  # 96-bit nonce for AES-GCM


def _get_encryption_key() -> bytes:
    """
    Load the 256-bit encryption key from environment.
    Key must be 32 bytes, base64-encoded in the env var.
    """
    raw = os.getenv("RERIR_TOKEN_ENCRYPTION_KEY")
    if not raw:
        raise RuntimeError(
            "RERIR_TOKEN_ENCRYPTION_KEY is not set. "
            "Generate one with: python -c \"import secrets, base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())\""
        )
    key = base64.urlsafe_b64decode(raw)
    if len(key) != 32:
        raise RuntimeError("RERIR_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes")
    return key


def encrypt_token(plaintext: str) -> str:
    """
    Encrypt a token string. Returns base64-encoded nonce+ciphertext.
    Never logs the plaintext.
    """
    key = _get_encryption_key()
    aesgcm = AESGCM(key)
    nonce = secrets.token_bytes(_NONCE_SIZE)
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), None)
    # Prefix the nonce so we can extract it during decryption
    return base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")


def decrypt_token(encrypted: str) -> str:
    """
    Decrypt a token previously encrypted with encrypt_token().
    Never logs the decrypted value.
    """
    key = _get_encryption_key()
    aesgcm = AESGCM(key)
    raw = base64.urlsafe_b64decode(encrypted)
    nonce = raw[:_NONCE_SIZE]
    ciphertext = raw[_NONCE_SIZE:]
    plaintext = aesgcm.decrypt(nonce, ciphertext, None)
    return plaintext.decode("utf-8")


def rotate_key(old_encrypted: str, old_key_b64: str) -> str:
    """
    Re-encrypt a token from an old key to the current key.
    Used during key rotation: read with old key, write with new key.
    """
    old_key = base64.urlsafe_b64decode(old_key_b64)
    if len(old_key) != 32:
        raise RuntimeError("Old key must decode to exactly 32 bytes")

    aesgcm_old = AESGCM(old_key)
    raw = base64.urlsafe_b64decode(old_encrypted)
    nonce = raw[:_NONCE_SIZE]
    ciphertext = raw[_NONCE_SIZE:]
    plaintext = aesgcm_old.decrypt(nonce, ciphertext, None)

    # Re-encrypt with current key
    return encrypt_token(plaintext.decode("utf-8"))
