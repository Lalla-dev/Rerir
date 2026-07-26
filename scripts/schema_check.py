import os
from supabase import create_client
from dotenv import load_dotenv

load_dotenv()
url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_ANON_KEY") # service role key
db = create_client(url, key)

res = db.rpc("exec_sql", {"sql": "SELECT column_name FROM information_schema.columns WHERE table_name = 'contacts';"}).execute()
print(res)
