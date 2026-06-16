import urllib.request
import urllib.error
import json
import jwt
import time

SECRET = "9559d1c0-009c-4e5d-af5e-92bd08170d80"

def get_token():
    payload = {
        "sub": "test_auth_uid_123",
        "email": "test@example.com",
        "role": "authenticated",
        "aud": "authenticated"
    }
    return jwt.encode(payload, SECRET, algorithm="HS256")

token = get_token()

def run_import(rows, mode, dry_run=False):
    req = urllib.request.Request(
        "http://localhost:8001/data-studio/import/csv",
        data=json.dumps({
            "rows": rows,
            "import_mode": mode,
            "dry_run": dry_run
        }).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}"
        },
        method="POST"
    )
    start = time.time()
    try:
        with urllib.request.urlopen(req) as response:
            res = json.loads(response.read().decode())
    except urllib.error.HTTPError as e:
        res = {"error": e.read().decode()}
    duration = time.time() - start
    return res, duration

def generate_rows(n):
    return [{"data": {"Name": f"User {i}", "Email": f"user{i}@example.com", "Company": "TestCo", "Deal Value": "100", "Notes": "Note!"}} for i in range(n)]

with open("test_output.txt", "w") as f:
    def write(s):
        print(s, end="")
        f.write(s)
        f.flush()
        
    write("--- 1. Import same CSV twice ---\n")
    base_rows = generate_rows(5)
    write(f"Initial import (create): {run_import(base_rows, 'create')[0]}\n")

    for mode in ["skip", "update", "create"]:
        write(f"Second import ({mode}): {run_import(base_rows, mode)[0]}\n")

    write("\n--- 2. Timing test ---\n")
    for n in [10]: # Just 10 to see if it works
        write(f"Generating {n} rows...\n")
        rows = generate_rows(n)
        write(f"Importing {n} rows...\n")
        res, duration = run_import(rows, "skip", dry_run=True)
        write(f"{n} rows (dry run skip) took {duration:.2f}s: {res}\n")
        res, duration = run_import(rows, "skip", dry_run=False)
        write(f"{n} rows (real skip) took {duration:.2f}s: {res}\n")



