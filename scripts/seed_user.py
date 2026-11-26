"""
Local development helper to seed a test user in Supabase Auth and ensure
corresponding public.tenants / public.users records exist.

Security invariants:
- Uses get_service_db_client() (SUPABASE_SERVICE_ROLE_KEY) rather than SUPABASE_ANON_KEY.
- NEVER writes JWTs, access tokens, or passwords to disk (no test_token.txt).
- NEVER prints raw JWTs, secrets, or credentials to stdout.
"""
import argparse
import secrets
import uuid

from dotenv import load_dotenv

from backend.database.connection import get_service_db_client


def seed_test_user(email: str | None = None, display_name: str = "Test User") -> dict:
    load_dotenv()
    client = get_service_db_client()

    target_email = email or f"test_{uuid.uuid4().hex[:8]}@example.com"
    generated_password = f"Tmp!{secrets.token_urlsafe(18)}"

    created = client.auth.admin.create_user(
        {
            "email": target_email,
            "password": generated_password,
            "email_confirm": True,
        }
    )
    user_id = str(created.user.id)

    existing = client.table("users").select("id, tenant_id").eq("id", user_id).execute()
    if existing and getattr(existing, "data", None):
        tenant_id = str(existing.data[0]["tenant_id"])
    else:
        tenant_id = str(uuid.uuid4())
        client.table("tenants").insert({"id": tenant_id}).execute()
        client.table("users").insert(
            {
                "id": user_id,
                "tenant_id": tenant_id,
                "email": target_email,
                "display_name": display_name,
                "role": "admin",
                "is_admin": True,
            }
        ).execute()

    return {
        "user_id": user_id,
        "tenant_id": tenant_id,
        "email": target_email,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed a test user in Supabase without writing any tokens to disk."
    )
    parser.add_argument("--email", default=None, help="Optional email for the test user")
    parser.add_argument("--display-name", default="Test User")
    args = parser.parse_args()

    result = seed_test_user(email=args.email, display_name=args.display_name)
    print("Seeded test user successfully (no credentials printed or written to disk):")
    print(f"  user_id  : {result['user_id']}")
    print(f"  tenant_id: {result['tenant_id']}")
    print(f"  email    : {result['email']}")


if __name__ == "__main__":
    main()
