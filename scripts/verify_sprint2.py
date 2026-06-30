import os
import requests
import uuid
import time
import concurrent.futures

# --- Verification Guide ---
# To run this script:
# 1. Open Supabase Dashboard.
# 2. In SQL Editor, run `insert into tenants (id) values (uuid_generate_v4())` twice to create two tenants.
# 3. Use Supabase Auth (or a test token generator script) to create two users (User A mapped to Tenant A, User B mapped to Tenant B).
# 4. Generate JWTs for both users.
# 5. Set environment variables:
#    export TEST_TOKEN_A="jwt_from_user_A"
#    export TEST_TOKEN_B="jwt_from_user_B"
# 6. Ensure the FastAPI backend is running locally on port 8000.
# 7. Run: `python scripts/verify_sprint2.py`

API_URL = "http://localhost:8000/api/v2/contacts"
TOKEN_A = os.getenv("TEST_TOKEN_A")
TOKEN_B = os.getenv("TEST_TOKEN_B")

def headers(token):
    return {"Authorization": f"Bearer {token}"}

def run_tests():
    if not TOKEN_A or not TOKEN_B:
        print("🚨 SKIP: Set TEST_TOKEN_A and TEST_TOKEN_B to execute full suite against local API.")
        return

    stats = {"passed": 0, "failed": 0, "warnings": []}
    
    def assert_test(name, condition, error_msg):
        if condition:
            print(f"✅ {name}")
            stats["passed"] += 1
        else:
            print(f"❌ {name} FAILED: {error_msg}")
            stats["failed"] += 1

    print("=== BEGIN SPRINT 2 VERIFICATION ===\n")
    
    unique_name = f"Company {uuid.uuid4().hex[:6]}"
    
    # 1. Basic CRUD
    t0 = time.time()
    res_create = requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": unique_name})
    t_create = time.time() - t0
    assert_test("Create Contact", res_create.status_code == 201, f"Status {res_create.status_code}")
    contact_id = res_create.json().get("id", "")
    
    # 2. Missing Required Fields
    res_missing = requests.post(API_URL, headers=headers(TOKEN_A), json={"email": "no-name@example.com"})
    assert_test("Missing Required Field (canonical_name)", res_missing.status_code == 422, "Should return 422 Validation Error")

    # 3. Invalid UUID Request
    res_uuid = requests.get(f"{API_URL}/invalid-uuid-string", headers=headers(TOKEN_A))
    # PostgREST returns 400 for invalid UUID syntax
    assert_test("Invalid UUID Handling", res_uuid.status_code in [400, 422], "Should fail gracefully on invalid UUID")

    # 4. SQL Injection Attempt
    sql_inj = f"{unique_name}'; DROP TABLE contacts; --"
    res_sql = requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": sql_inj})
    assert_test("SQL Injection Prevention", res_sql.status_code == 201, "Should treat injection string as literal data without executing")
    if res_sql.status_code == 201:
        requests.delete(f"{API_URL}/{res_sql.json()['id']}", headers=headers(TOKEN_A))

    # 5. XSS Payload
    xss_payload = "<script>alert('XSS')</script>"
    res_xss = requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": xss_payload})
    assert_test("XSS Payload Sanitization (DB Layer)", res_xss.status_code == 201, "Should store XSS payload exactly as provided; frontend must sanitize on render")
    if res_xss.status_code == 201:
        requests.delete(f"{API_URL}/{res_xss.json()['id']}", headers=headers(TOKEN_A))

    # 6. Pagination & Sorting
    requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": "A_Company"})
    requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": "Z_Company"})
    
    res_sort = requests.get(f"{API_URL}?limit=1&sort_by=canonical_name&sort_desc=false", headers=headers(TOKEN_A))
    assert_test("Pagination (Limit)", len(res_sort.json()) == 1, "Should respect limit=1")
    assert_test("Sorting (canonical_name asc)", res_sort.json()[0]["canonical_name"] == "A_Company", "Should sort correctly")

    # 7. Search & Performance
    t0 = time.time()
    res_search = requests.get(f"{API_URL}?search=Z_Company", headers=headers(TOKEN_A))
    t_search = time.time() - t0
    assert_test("Search Filtering", res_search.json()[0]["canonical_name"] == "Z_Company", "Should filter by search query")
    if t_search > 0.5:
        stats["warnings"].append(f"Search performance slow: {t_search:.2f}s")

    # 8. Duplicate Rejection & Transaction Rollback
    res_dup = requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": unique_name})
    assert_test("Duplicate Canonical Name Rejected", res_dup.status_code == 400, "Should enforce unique constraint")

    # 9. Tenant Isolation (RLS)
    res_b = requests.get(f"{API_URL}/{contact_id}", headers=headers(TOKEN_B))
    assert_test("Cross-Tenant Isolation (RLS)", res_b.status_code == 404, "User B should not see User A's contact")
    
    # 10. Concurrent Creation (Race Conditions)
    print("Testing Concurrent Contact Creation...")
    race_name = f"RaceCorp {uuid.uuid4().hex[:6]}"
    def create_race():
        return requests.post(API_URL, headers=headers(TOKEN_A), json={"canonical_name": race_name})
    
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(create_race) for _ in range(5)]
        results = [f.result() for f in futures]
    
    success_count = sum(1 for r in results if r.status_code == 201)
    error_count = sum(1 for r in results if r.status_code == 400)
    assert_test("Concurrent Creation Prevention", success_count == 1 and error_count == 4, "Only 1 should succeed, 4 should fail with constraints")

    # Clean up
    requests.delete(f"{API_URL}/{contact_id}", headers=headers(TOKEN_A))
    
    # 11. Large Dataset Warning
    stats["warnings"].append("Large Dataset (10k+ contacts) test skipped. Requires a bulk seed script which is outside standard verification scope but should be tested in staging.")
    
    print("\n=== VERIFICATION SUMMARY ===")
    print(f"Total Tests: {stats['passed'] + stats['failed']}")
    print(f"Passed: {stats['passed']}")
    print(f"Failed: {stats['failed']}")
    if stats['warnings']:
        print("\nWarnings:")
        for w in stats['warnings']:
            print(f" - {w}")
    
    if stats["failed"] > 0:
        exit(1)

if __name__ == "__main__":
    run_tests()
