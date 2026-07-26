import os
from supabase import create_client
from dotenv import load_dotenv

load_dotenv()
url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_ANON_KEY")
db = create_client(url, key)

res = db.table("users").select("*").execute()
print(res.data)
