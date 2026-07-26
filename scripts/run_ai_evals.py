import asyncio
import json
import os
import sys
from datetime import datetime
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv(dotenv_path='c:/Users/Shubham/Desktop/ai-workspace/.env')

genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
model = genai.GenerativeModel("gemini-2.5-flash")

async def evaluate_case(case, template):
    input_data = case["input"]
    
    contacts_str = json.dumps(input_data["existing_contacts"])
    
    prompt = template["instructions"].format(
        input_type=input_data["input_type"],
        source=input_data["source"],
        content=input_data["content"],
        metadata="{}",
        contacts_str=contacts_str,
        hint_contact=input_data["hint_contact"] or 'None',
        today_date=datetime.now().strftime('%Y-%m-%d'),
        today_day=datetime.now().strftime('%A')
    )
    
    start_time = asyncio.get_event_loop().time()
    try:
        # Run in executor to avoid blocking if the SDK isn't fully async
        loop = asyncio.get_running_loop()
        response = await loop.run_in_executor(None, lambda: model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                response_schema=template["schema"],
            )
        ))
        end_time = asyncio.get_event_loop().time()
        
        output = json.loads(response.text)
        
        # Calculate tokens/cost
        cost = 0.0
        if hasattr(response, "usage_metadata"):
            input_tokens = response.usage_metadata.prompt_token_count
            output_tokens = response.usage_metadata.candidates_token_count
            cost = (input_tokens / 1_000_000 * 0.075) + (output_tokens / 1_000_000 * 0.30)
            
        return {
            "case_id": case["id"],
            "success": True,
            "output": output,
            "latency": end_time - start_time,
            "cost": cost,
            "error": None
        }
    except Exception as e:
        end_time = asyncio.get_event_loop().time()
        return {
            "case_id": case["id"],
            "success": False,
            "output": None,
            "latency": end_time - start_time,
            "cost": 0.0,
            "error": str(e)
        }

def analyze_results(results, dataset):
    total = len(dataset)
    passed = 0
    total_latency = 0.0
    total_cost = 0.0
    
    false_positives = 0
    false_negatives = 0
    
    for case in dataset:
        result = next((r for r in results if r["case_id"] == case["id"]), None)
        if not result or not result["success"]:
            false_negatives += 1
            continue
            
        expected = case["expected_output"]
        actual = result["output"]
        
        total_latency += result["latency"]
        total_cost += result["cost"]
        
        # Accuracy check
        contact_match = actual.get("contact", {}).get("name", "").lower() == expected["contact_name"].lower()
        
        # Proposal check
        expected_types = set([p["type"] for p in expected["proposals"]])
        actual_types = set([p["type"] for p in actual.get("proposals", [])])
        
        if contact_match and expected_types.issubset(actual_types):
            passed += 1
        else:
            # Calculate FP / FN on proposal level
            missing = expected_types - actual_types
            extra = actual_types - expected_types
            false_negatives += len(missing)
            false_positives += len(extra)
            
            # If contact mismatched, count as FN
            if not contact_match:
                false_negatives += 1
                
    accuracy = (passed / total) * 100 if total > 0 else 0
    avg_latency = total_latency / total if total > 0 else 0
    
    return {
        "accuracy": accuracy,
        "false_positives": false_positives,
        "false_negatives": false_negatives,
        "avg_latency": avg_latency,
        "total_cost": total_cost,
        "passed": passed,
        "total": total
    }

async def main():
    print("Running AI Evaluations...")
    
    # Load Dataset
    dataset_path = os.path.join(os.path.dirname(__file__), "..", "tests", "data", "golden_dataset.json")
    with open(dataset_path, "r") as f:
        dataset = json.load(f)
        
    # Load Prompt
    prompt_path = os.path.join(os.path.dirname(__file__), "..", "backend", "ai", "prompts", "capture_v1.json")
    with open(prompt_path, "r") as f:
        template = json.load(f)
        
    print(f"Loaded {len(dataset)} cases. Evaluating against prompt {template['id']} ({template['version']}).")
    
    tasks = [evaluate_case(case, template) for case in dataset]
    results = await asyncio.gather(*tasks)
    
    metrics = analyze_results(results, dataset)
    
    print("\n--- AI Benchmark Report ---")
    print(f"Prompt Version: {template['id']} ({template['version']})")
    print(f"Overall Accuracy: {metrics['accuracy']:.2f}% ({metrics['passed']}/{metrics['total']})")
    print(f"False Positives: {metrics['false_positives']}")
    print(f"False Negatives: {metrics['false_negatives']}")
    print(f"Average Latency: {metrics['avg_latency']:.2f}s")
    print(f"Estimated Cost: ${metrics['total_cost']:.4f}")
    
    # Write report
    report_content = f"""# AI Benchmark Report: {template['id']}
    
**Date:** {datetime.now().strftime('%Y-%m-%d')}
**Prompt Version:** {template['version']}

## Metrics
- **Accuracy:** {metrics['accuracy']:.2f}%
- **False Positives:** {metrics['false_positives']}
- **False Negatives:** {metrics['false_negatives']}
- **Average Latency:** {metrics['avg_latency']:.2f}s
- **Total Cost:** ${metrics['total_cost']:.4f}

## Regression Gate
{"✅ PASS" if metrics['accuracy'] >= 95 else "❌ FAIL"} (Threshold: 95%)
"""
    
    with open("benchmark_v1.md", "w", encoding="utf-8") as f:
        f.write(report_content)
        
    if metrics['accuracy'] < 95:
        print("\n[FAIL] REGRESSION GATE FAILED. Accuracy below 95%.")
        sys.exit(1)
    else:
        print("\n[PASS] REGRESSION GATE PASSED.")
        sys.exit(0)

if __name__ == "__main__":
    asyncio.run(main())
