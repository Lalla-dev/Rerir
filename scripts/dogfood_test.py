import requests
import json
import time

BASE_URL = "http://localhost:8000/api/v2"

HEADERS = {
    "Content-Type": "application/json",
    "Authorization": "Bearer test-token"
}

def run_test(name, payload, endpoint="/capture/"):
    print(f"\n--- Running Test: {name} ---")
    start = time.time()
    try:
        res = requests.post(f"{BASE_URL}{endpoint}", json=payload, headers=HEADERS)
        latency = time.time() - start
        
        if res.status_code == 200:
            print(f"[SUCCESS] ({latency:.2f}s)")
            return res.json()
        else:
            print(f"[FAILED] with {res.status_code}: {res.text} ({latency:.2f}s)")
            return {"error": res.text, "status": res.status_code}
    except Exception as e:
        print(f"[EXCEPTION] {e}")
        return {"error": str(e)}

def dogfood_suite():
    annoyances = []
    
    # 1. Empty meeting transcript
    res = run_test("Empty Transcript", {
        "input_type": "meeting_transcript",
        "content": "",
        "source": "webapp"
    })
    if res.get("error"):
        annoyances.append({"point": "Empty transcript causes 500/400 unhandled error", "severity": "High", "fix": "Gracefully handle empty content."})
    elif len(res.get("proposals", [])) > 0:
        annoyances.append({"point": "Empty transcript generated hallucinated proposals", "severity": "Critical", "fix": "Short-circuit execution for empty content."})

    # 2. Huge meeting transcript
    huge_content = "This is a meeting about AI. " * 5000
    res = run_test("Huge Transcript (10k+ words)", {
        "input_type": "meeting_transcript",
        "content": huge_content,
        "source": "webapp"
    })
    if res.get("error"):
        annoyances.append({"point": "Huge transcript failed processing (likely token limit)", "severity": "Critical", "fix": "Implement chunking or strict context window truncation before sending to Gemini."})
    
    # 3. Spam email
    spam_content = "Hi, we can boost your SEO by 1000%! Click here to buy our services for $99. No CRM needed."
    res = run_test("Spam Email", {
        "input_type": "email",
        "content": spam_content,
        "source": "email_forward"
    })
    if "proposals" in res and len(res["proposals"]) > 0:
        types = [p["type"] for p in res["proposals"]]
        annoyances.append({"point": f"Spam email generated proposals: {types}", "severity": "Medium", "fix": "Add a 'spam_detected' flag to the prompt to ignore marketing spam."})

    # 4. Internal company emails
    internal_content = "Hey Shubham, did you push the new code to staging? - Mike"
    res = run_test("Internal Email", {
        "input_type": "email",
        "content": internal_content,
        "source": "email_forward"
    })
    if "proposals" in res and len(res["proposals"]) > 0:
        annoyances.append({"point": "Internal chatter generated CRM proposals", "severity": "Medium", "fix": "Prompt needs to detect internal domains and ignore them."})

    # 5. Wrong contact names (fuzzy match test)
    res = run_test("Misspelled Name", {
        "input_type": "email",
        "content": "Hi Rerir team, I'm Myke Ras from Acmr Corp. We want to buy.",
        "source": "webapp"
    })
    
    print("\n\nTest Suite Complete. Generating Annoyances Report.")
    for a in annoyances:
        print(f"- {a['severity']}: {a['point']}")

if __name__ == "__main__":
    dogfood_suite()
