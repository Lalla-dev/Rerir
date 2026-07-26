import requests
import time
import json
import os

token = ""
try:
    with open("test_token.txt", "r") as f:
        token = f.read().strip()
except FileNotFoundError:
    print("Warning: test_token.txt not found.")

API_BASE = "http://127.0.0.1:8000/api/v2"
HEADERS = {"Authorization": f"Bearer {token}"} if token else {}

def verify_trust_metadata(proposals, scenario_name):
    passed = True
    print(f"\n--- Verifying Trust Metadata for: {scenario_name} ---")
    for p in proposals:
        print(f"   Proposal: {p['type']}")
        
        # Scenario 4: Merge Contact specific checks
        if scenario_name == "Scenario 4 - Duplicate Contact" and p['type'] != "merge_contact":
            continue
            
        checks = {
            "human_summary": p.get('human_summary'),
            "confidence_reasons": p.get('confidence_reasons'),
            "source_context": p.get('source_context'),
            "confidence": p.get('confidence')
        }
        
        for k, v in checks.items():
            if not v:
                print(f"     ❌ Missing {k}")
                passed = False
            else:
                if k == 'confidence_reasons':
                    print(f"     ✅ {k}: {len(v)} reasons provided")
                elif k == 'confidence':
                    print(f"     ✅ {k}: {v}")
                elif k == 'source_context':
                    print(f"     ✅ {k}: {v.get('subject', 'N/A')} - {v.get('timestamp', 'N/A')}")
                else:
                    print(f"     ✅ {k}: {v}")
    return passed

def run_scenario(name, payload, should_commit=True):
    print(f"\n==============================================")
    print(f"🚀 Running {name}")
    print(f"==============================================")
    
    start = time.time()
    res = requests.post(f"{API_BASE}/capture", json=payload, headers=HEADERS)
    if res.status_code != 200:
        print(f"❌ Capture failed: {res.text}")
        return False
        
    data = res.json()
    capture_event_id = data["capture_event_id"]
    print(f"✅ Capture Processed in {data['processing_time_ms']}ms")
    print(f"   Resolved Contact: {data['resolved_contact']['name']} (New: {data['resolved_contact']['is_new']})")
    
    if not verify_trust_metadata(data["proposals"], name):
        print("❌ Trust metadata missing. Aborting scenario.")
        return False

    if not should_commit:
        return True
        
    # Commit
    print("\n--- Committing Proposals ---")
    decisions = [{"proposal_id": p["id"], "action": "accept"} for p in data["proposals"]]
    commit_res = requests.post(f"{API_BASE}/capture/{capture_event_id}/commit", json={"decisions": decisions}, headers=HEADERS)
    if commit_res.status_code != 200:
        print(f"❌ Commit failed: {commit_res.text}")
        return False
    print(f"✅ Committed {commit_res.json()['committed']} proposals")
    
    # Undo
    print("\n--- Reversing Action (Undo) ---")
    undo_res = requests.post(f"{API_BASE}/capture/{capture_event_id}/undo", headers=HEADERS)
    if undo_res.status_code != 200:
        print(f"❌ Undo failed: {undo_res.text}")
        return False
    print(f"✅ Actions undone successfully. Undo ID: {undo_res.json()['undo_event_id']}")
    
    # Feedback
    if len(data["proposals"]) > 0:
        print("\n--- Submitting User Feedback ---")
        feedback_res = requests.post(f"{API_BASE}/capture/proposals/{data['proposals'][0]['id']}/feedback", json={
            "correction": {"type": "down"},
            "reason": "Test feedback"
        }, headers=HEADERS)
        if feedback_res.status_code == 200:
            print("✅ Feedback submitted successfully.")
        else:
            print(f"❌ Feedback failed: {feedback_res.text}")
            
    return True

def run_smoke_test():
    print("🚀 Starting Sprint 4: Comprehensive AI Trust Smoke Test\n")
    
    s1 = run_scenario("Scenario 1 - Gmail", {
        "input_type": "email",
        "source": "webapp",
        "content": "Hi there, just wanted to confirm that Jane approved the Q3 proposal yesterday. Our budget for the next phase is $150k. Let's touch base next week.",
        "metadata": {"subject": "Re: Q3 Proposal", "timestamp": "2024-05-10T10:00:00Z"}
    })
    
    s2 = run_scenario("Scenario 2 - Meeting", {
        "input_type": "meeting_transcript",
        "source": "webapp",
        "content": "Speaker 1 (Lisa): We should follow up with David on the security requirements. Speaker 2 (You): Agreed. I'll send the architecture doc by Friday. Lisa: Perfect, the deal size is roughly $50k if we pass security.",
        "metadata": {"subject": "Sync with Lisa", "timestamp": "2024-05-10T11:00:00Z"}
    })
    
    s3 = run_scenario("Scenario 3 - Manual Note", {
        "input_type": "typed_note",
        "source": "webapp",
        "content": "Met with John Doe at the conference. He's VP of Sales at Acme Corp. They use Salesforce but are unhappy with the AI capabilities. Call him next week.",
        "metadata": {"timestamp": "2024-05-10T14:00:00Z"}
    })
    
    s4 = run_scenario("Scenario 4 - Duplicate Contact", {
        "input_type": "email",
        "source": "webapp",
        "content": "Hey it's L. Wang from Acme Corp. Reaching out about the previous thread.",
        "metadata": {"subject": "Acme Corp update", "timestamp": "2024-05-10T15:00:00Z"}
    }, should_commit=False)

    if s1 and s2 and s3 and s4:
        print("\n🎉 ALL SCENARIOS PASSED: Trust Layer Verified!")
    else:
        print("\n❌ SOME SCENARIOS FAILED. Check logs above.")

if __name__ == "__main__":
    run_smoke_test()
