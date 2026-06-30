import json
import random

def generate_test_data(count=100):
    scenarios = []
    
    # Templates for generation
    companies = ["Acme Corp", "Stark Industries", "Wayne Enterprises", "Globex", "Initech", "Umbrella Corp", "Cyberdyne", "Soylent", "Massive Dynamic", "Hooli"]
    names = ["John Smith", "Jane Doe", "Bob Vance", "Alice Johnson", "Charlie Brown", "Diana Prince", "Bruce Wayne", "Clark Kent", "Peter Parker", "Tony Stark"]
    products = ["SaaS Platform", "Cloud Migration", "Enterprise License", "Security Audit", "API Integration"]
    
    # 1. Simple Typed Notes (Clear intent)
    for _ in range(count // 5):
        name = random.choice(names)
        company = random.choice(companies)
        val = random.randint(10, 100) * 1000
        scenarios.append({
            "type": "typed_note",
            "content": f"Just had a great call with {name} from {company}. They are ready to move forward with the {random.choice(products)} for ${val}. Send them the contract next week.",
            "expected_proposals": ["create_memory", "update_deal", "create_followup"]
        })
        
    # 2. Long Meeting Transcripts (High noise)
    for _ in range(count // 5):
        name = random.choice(names)
        company = random.choice(companies)
        scenarios.append({
            "type": "meeting_transcript",
            "content": f"Speaker 1: Hi {name}, thanks for joining. \nSpeaker 2 ({name}): Thanks for having me. The weather here in Seattle is crazy right now. \nSpeaker 1: Yeah, same here in SF. Anyway, about the {company} deal... we need to push the timeline back to Q4 because of budget cuts. \nSpeaker 2: I understand. Let's touch base in November. Also, we are looking at Salesforce as an alternative, just FYI. \nSpeaker 1: Got it. We will send a revised proposal.",
            "expected_proposals": ["create_memory", "update_deal", "create_followup", "competitor_mention", "risk_flag"]
        })
        
    # 3. Emails with Multiple Contacts (Ambiguity)
    for _ in range(count // 5):
        name1, name2 = random.sample(names, 2)
        scenarios.append({
            "type": "email",
            "content": f"Hi team,\n\nI just heard back from {name1} and {name2}. {name1} is out on leave, so {name2} will be taking over the account. {name2} wants to schedule a demo for Thursday.",
            "expected_proposals": ["create_memory", "create_followup"],
            "metadata": {"from": f"{name1.lower().replace(' ', '.')}@example.com", "to": "sales@rerir.com", "subject": "Account transition"}
        })
        
    # 4. Short / Ambiguous (Hallucination risk)
    for _ in range(count // 5):
        scenarios.append({
            "type": "chat_export",
            "content": "Follow up with him tomorrow about the pricing.",
            "expected_proposals": ["create_followup"]
        })
        
    # 5. Complex / Contradictory (Logic test)
    for _ in range(count - len(scenarios)):
        name = random.choice(names)
        scenarios.append({
            "type": "voice_transcript",
            "content": f"Note to self... {name} said they want to buy, wait no, they said they don't have budget until next year. Cancel the deal. Actually, let's just downgrade it to Lead stage.",
            "expected_proposals": ["create_memory", "update_deal"]
        })
        
    random.shuffle(scenarios)
    
    with open("capture_test_data.json", "w") as f:
        json.dump(scenarios, f, indent=2)

if __name__ == "__main__":
    generate_test_data()
    print("Generated 100 test cases in capture_test_data.json")
