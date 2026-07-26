import os
import uuid
from supabase import create_client
from dotenv import load_dotenv

load_dotenv()
url = os.getenv("SUPABASE_URL")
# Use the service role key to use admin auth API. Wait, SUPABASE_ANON_KEY in .env is actually the service role key!
key = os.getenv("SUPABASE_ANON_KEY") 
supabase = create_client(url, key)

email = f"test_{uuid.uuid4().hex[:6]}@example.com"
password = "TestPassword123!"

print(f"Creating user {email}...")
# Create user in auth.users
user = supabase.auth.admin.create_user({
    "email": email,
    "password": password,
    "email_confirm": True
})

user_id = user.user.id

# The trigger might automatically create the tenant and user. Let's check.
import time
time.sleep(2)

res = supabase.table("users").select("*").eq("id", user_id).execute()
if res.data:
    print(f"Trigger created user: {res.data[0]}")
else:
    print("No trigger detected, creating tenant and user manually...")
    tenant_id = str(uuid.uuid4())
    supabase.table("tenants").insert({"id": tenant_id}).execute()
    supabase.table("users").insert({
        "id": user_id, 
        "tenant_id": tenant_id, 
        "email": email, 
        "display_name": "Test User"
    }).execute()
    print(f"Created tenant {tenant_id} and user {user_id}")

# Now log in to get a real JWT
auth_res = supabase.auth.sign_in_with_password({"email": email, "password": password})
jwt = auth_res.session.access_token
print(f"JWT: {jwt}")

# Write the JWT to a file so the smoke test can use it
with open("test_token.txt", "w") as f:
    f.write(jwt)
