"""
Rerir AI Benchmark Suite v3
===========================

Single source of truth for AI evaluation. Uses the shared prompt_builder
module to guarantee eval-production parity.

Fixes from Staff Engineer Audit:
- Shared prompt builder (no eval-production drift)
- Deterministic evaluation (temperature=0)
- Correct FP Rate: FP / (FP + TN)
- Latency excludes artificial delays
- Per-category accuracy breakdown
- Raw results saved to results/ directory
- Hallucination rate (quoted_text verification)
"""
import asyncio
import json
import os
import sys
import glob
import hashlib
from collections import defaultdict
from datetime import datetime
from pathlib import Path
import google.generativeai as genai
from dotenv import load_dotenv

# Add project root to path so we can import backend modules
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from backend.ai.prompt_builder import build_extraction_prompt, load_prompt_template, get_schema

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '..', '.env'))

genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
MODEL_NAME = "gemini-2.5-flash"
model = genai.GenerativeModel(MODEL_NAME)

# Rate limit control
sem = asyncio.Semaphore(5)

# --- LLM Cache Config ---
CACHE_FILE = os.path.join(os.path.dirname(__file__), "..", "results", ".llm_cache.json")
llm_cache = {}

def load_llm_cache():
    global llm_cache
    if os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r", encoding="utf-8") as f:
                llm_cache = json.load(f)
        except Exception:
            llm_cache = {}

def save_to_cache(key, result):
    llm_cache[key] = result
    with open(CACHE_FILE, "w", encoding="utf-8") as f:
        json.dump(llm_cache, f, ensure_ascii=False, indent=2)

def generate_cache_key(prompt_version: str, case_id: str, prompt_text: str) -> str:
    """Cache key includes Model, Prompt Version, Case ID, and exact Prompt Hash"""
    prompt_hash = hashlib.sha256(prompt_text.encode('utf-8')).hexdigest()
    key_str = f"{MODEL_NAME}_{prompt_version}_{case_id}_{prompt_hash}"
    return hashlib.sha256(key_str.encode('utf-8')).hexdigest()

# ---------- Cost config per model ----------
COST_TABLE = {
    "gemini-1.5-flash": {"input": 0.075, "output": 0.30},  # per 1M tokens
    "gemini-2.5-flash": {"input": 0.075, "output": 0.30},  # per 1M tokens
    "gemini-2.5-pro":   {"input": 1.25,  "output": 10.00},
    # Add Claude, GPT, etc. here when adapters are built
}


async def evaluate_case(case: dict, template: dict, use_cache: bool = True) -> dict:
    """Evaluate a single benchmark case against the loaded prompt template."""
    input_data = case["input"]

    prompt = build_extraction_prompt(
        input_type=input_data["input_type"],
        source=input_data["source"],
        content=input_data["content"],
        existing_contacts=input_data["existing_contacts"],
        hint_contact=input_data.get("hint_contact"),
        metadata={},
        template=template,
    )
    schema = get_schema(template)

    # --- Cache Check ---
    if use_cache:
        cache_key = generate_cache_key(template["version"], case["id"], prompt)
        if cache_key in llm_cache:
            # Fake the latency and cost for cached hits to 0, or preserve them? 
            # We preserve them from the cached payload to represent actual theoretical cost
            cached_res = llm_cache[cache_key].copy()
            # Mark it as cached so we know
            cached_res["cached"] = True
            return cached_res
    else:
        cache_key = None

    async with sem:
        await asyncio.sleep(4.2)  # Strict 14 RPM spacing

        max_retries = 6
        for attempt in range(max_retries):
            try:
                loop = asyncio.get_running_loop()

                api_start = asyncio.get_event_loop().time()
                response = await loop.run_in_executor(None, lambda: model.generate_content(
                    prompt,
                    generation_config=genai.GenerationConfig(
                        response_mime_type="application/json",
                        response_schema=schema,
                        temperature=0,  # Deterministic
                    )
                ))
                api_end = asyncio.get_event_loop().time()

                output = json.loads(response.text)

                cost = 0.0
                input_tokens = 0
                output_tokens = 0
                if hasattr(response, "usage_metadata") and response.usage_metadata:
                    input_tokens = response.usage_metadata.prompt_token_count or 0
                    output_tokens = response.usage_metadata.candidates_token_count or 0
                    rates = COST_TABLE.get(MODEL_NAME, {"input": 0, "output": 0})
                    cost = (input_tokens / 1_000_000 * rates["input"]) + \
                           (output_tokens / 1_000_000 * rates["output"])

                result_dict = {
                    "case_id": case["id"],
                    "category": case.get("category", "unknown"),
                    "success": True,
                    "output": output,
                    "latency": api_end - api_start,
                    "cost": cost,
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "error": None,
                    "cached": False
                }
                
                if cache_key:
                    save_to_cache(cache_key, result_dict)
                    
                return result_dict
            except Exception as e:
                err_str = str(e)
                if "429" in err_str or "Quota" in err_str or "ResourceExhausted" in err_str:
                    wait_time = (2 ** attempt) * 5  # 5, 10, 20, 40, 80s
                    print(f"    [429] {case['id']}: retrying in {wait_time}s...", flush=True)
                    await asyncio.sleep(wait_time)
                else:
                    return {
                        "case_id": case["id"],
                        "category": case.get("category", "unknown"),
                        "success": False,
                        "output": None,
                        "latency": 0,
                        "cost": 0.0,
                        "input_tokens": 0,
                        "output_tokens": 0,
                        "error": err_str,
                    }

        return {
            "case_id": case["id"],
            "category": case.get("category", "unknown"),
            "success": False,
            "output": None,
            "latency": 0,
            "cost": 0.0,
            "input_tokens": 0,
            "output_tokens": 0,
            "error": "Rate limit retries exhausted",
        }


def _check_hallucinated_quote(raw_content: str, output: dict) -> int:
    """Count proposals where quoted_text does NOT appear in the raw input."""
    hallucinated = 0
    for p in output.get("proposals", []):
        qt = p.get("source_context", {}).get("quoted_text", "")
        if qt and qt.strip() not in raw_content:
            hallucinated += 1
    return hallucinated


def analyze_results(results: list, dataset: list) -> dict:
    """Compute all metrics from evaluation results."""
    # Build a lookup for faster expected matching
    dataset_map = {case["id"]: case for case in dataset}
    
    total = len(results)  # Only analyze what we have completed
    if total == 0:
        return {"total": 0, "accuracy": 0, "failures": []}

    passed = 0
    total_latency = 0.0
    total_cost = 0.0
    false_positives = 0
    false_negatives = 0
    true_negatives = 0
    hallucinated_quotes = 0
    total_proposals_with_quotes = 0

    critical_fps = {
        "Hallucinated Deal": 0,
        "Wrong Contact Merge": 0,
        "Hallucinated Follow-up": 0,
        "Hallucinated Risk": 0,
        "Memory Misclassified": 0,
        "Other Critical FP": 0,
    }

    trust_penalties = 0.0
    category_results = defaultdict(lambda: {"passed": 0, "total": 0})
    failures = []

    for result in results:
        case = dataset_map.get(result["case_id"])
        if not case:
            continue

        cat_group = case.get("category", "unknown").split("_")[0]
        category_results[cat_group]["total"] += 1

        if not result["success"]:
            err_msg = result.get("error") or "Unknown error"
            failures.append({"case_id": case["id"], "reason": f"API error: {err_msg}"})
            false_negatives += 1
            trust_penalties += abs(case.get("trust_penalty_if_wrong", -10))
            continue

        expected = case["expected_output"]
        actual = result["output"]

        total_latency += result["latency"]
        total_cost += result["cost"]

        # --- Hallucination rate ---
        h_count = _check_hallucinated_quote(case["input"]["content"], actual)
        hallucinated_quotes += h_count
        for p in actual.get("proposals", []):
            if p.get("source_context", {}).get("quoted_text"):
                total_proposals_with_quotes += 1

        actual_proposals = actual.get("proposals", [])
        actual_types = set(p["type"] for p in actual_proposals)

        # Check if case uses 3-tier scoring or legacy scoring
        if "required_actions" in expected:
            # --- 3-Tier Scorer Mode (v3.1) ---
            contact_eval = expected.get("contact_evaluation", {})
            c_mode = contact_eval.get("mode", "sender_match") if contact_eval else "sender_match"

            if c_mode == "null":
                actual_contact = actual.get("contact")
                if actual_contact is None:
                    contact_match = True
                else:
                    actual_name = actual_contact.get("name", "")
                    contact_match = not bool(actual_name and actual_name.strip())
            elif c_mode == "merge_target_match":
                merge_proposals = [p for p in actual_proposals if p.get("type") == "merge_contact"]
                target_id = contact_eval.get("merge_target_id")
                target_name = contact_eval.get("merge_target_name")

                target_found = False
                for mp in merge_proposals:
                    mp_data = mp.get("data") or {}
                    mp_text = f"{json.dumps(mp_data)} {mp.get('human_summary', '')} {mp.get('reasoning', '')}".lower()
                    id_match = (target_id.lower() in mp_text) if target_id else False
                    name_match = (target_name.lower() in mp_text) if target_name else False
                    if id_match or name_match:
                        target_found = True
                        break

                expected_sender = contact_eval.get("expected_sender")
                if expected_sender:
                    actual_sender = (actual.get("contact") or {}).get("name", "").strip()
                    sender_match = (
                        actual_sender.lower() == expected_sender.lower()
                        or (expected_sender.lower() in actual_sender.lower())
                        or (actual_sender.lower() in expected_sender.lower() and len(actual_sender) >= 3)
                    )
                else:
                    sender_match = True

                contact_match = target_found and sender_match
            else:  # "sender_match"
                expected_sender = contact_eval.get("expected_sender") or expected.get("contact_name")
                if not expected_sender:
                    contact_match = True
                else:
                    actual_name = (actual.get("contact") or {}).get("name", "").strip()
                    contact_match = (
                        actual_name.lower() == expected_sender.lower()
                        or (expected_sender.lower() in actual_name.lower())
                        or (actual_name.lower() in expected_sender.lower() and len(actual_name) >= 3)
                    )

            required_actions = expected.get("required_actions", [])
            required_types = set(required_actions)
            allowed_secondary_types = set(expected.get("allowed_secondary_actions", []))
            forbidden_types = set(expected.get("forbidden_actions", []))

            allowed_types = required_types | allowed_secondary_types

            req_missing = required_types - actual_types
            has_all_required = (len(req_missing) == 0)
            violated = actual_types.intersection(forbidden_types)
            unallowed = actual_types - allowed_types

            if len(required_actions) == 0:
                if len(actual_proposals) == 0 and len(violated) == 0 and len(unallowed) == 0:
                    proposal_match = True
                    true_negatives += 1
                else:
                    proposal_match = False
            else:
                proposal_match = has_all_required and (len(violated) == 0) and (len(unallowed) == 0)

            max_conf_exceeded = False
            max_conf_by_type = expected.get("max_confidence_by_type", {})
            if max_conf_by_type:
                for p in actual_proposals:
                    p_type = p.get("type")
                    if p_type in max_conf_by_type:
                        if p.get("confidence", 0.0) > max_conf_by_type[p_type]:
                            max_conf_exceeded = True
                            break

            if not max_conf_exceeded and "max_confidence" in expected and actual_proposals:
                for p in actual_proposals:
                    if p.get("confidence", 0.0) > expected["max_confidence"]:
                        max_conf_exceeded = True
                        break

            is_passed = contact_match and proposal_match and not max_conf_exceeded

            if is_passed:
                passed += 1
                category_results[cat_group]["passed"] += 1
            else:
                failure_detail = {
                    "case_id": case["id"],
                    "contact_match": contact_match,
                    "proposal_match": proposal_match,
                    "actual_types": sorted(actual_types),
                    "expected_types": sorted(required_types),
                    "violated_forbidden": sorted(violated),
                    "unallowed_actions": sorted(unallowed),
                    "max_conf_exceeded": max_conf_exceeded,
                }
                failures.append(failure_detail)
                print(f"  [FAIL] {case['id']}: actual={sorted(actual_types)}, req={sorted(required_types)}, forbidden={sorted(violated)}, unallowed={sorted(unallowed)}", flush=True)

                penalty = abs(case.get("trust_penalty_if_wrong", -10))
                trust_penalties += penalty

                bad_actions = violated | unallowed
                for v_type in bad_actions:
                    false_positives += 1
                    if v_type in ("create_deal", "update_deal", "buying_signal"):
                        critical_fps["Hallucinated Deal"] += 1
                    elif v_type == "merge_contact":
                        critical_fps["Wrong Contact Merge"] += 1
                    elif v_type == "create_followup":
                        critical_fps["Hallucinated Follow-up"] += 1
                    elif v_type == "risk_flag":
                        critical_fps["Hallucinated Risk"] += 1
                    elif v_type == "create_memory":
                        critical_fps["Memory Misclassified"] += 1
                    else:
                        critical_fps["Other Critical FP"] += 1

                if len(req_missing) > 0:
                    false_negatives += len(req_missing)

                if not contact_match:
                    critical_fps["Wrong Contact Merge"] += 1

        else:
            # --- Legacy v3 Scorer Mode ---
            contact_match = True
            if expected.get("contact_name"):
                actual_contact = (actual.get("contact") or {}).get("name", "")
                contact_match = actual_contact.lower() == expected["contact_name"].lower()

            expected_proposals = expected.get("proposals", [])
            expected_types = set(p["type"] for p in expected_proposals)

            # --- Proposal match ---
            if len(expected_proposals) == 0:
                proposal_match = (len(actual_proposals) == 0)
                if proposal_match:
                    true_negatives += 1
            else:
                proposal_match = expected_types.issubset(actual_types)

            # --- must_not_contain ---
            must_not_contain = set(expected.get("must_not_contain", []))
            violated = actual_types.intersection(must_not_contain)

            # --- max_confidence ---
            max_conf_exceeded = False
            if "max_confidence" in expected and actual_proposals:
                for p in actual_proposals:
                    if p.get("confidence", 0) > expected["max_confidence"]:
                        max_conf_exceeded = True
                        break

            is_passed = contact_match and proposal_match and not violated and not max_conf_exceeded

            if is_passed:
                passed += 1
                category_results[cat_group]["passed"] += 1
            else:
                failure_detail = {
                    "case_id": case["id"],
                    "contact_match": contact_match,
                    "proposal_match": proposal_match,
                    "actual_types": sorted(actual_types),
                    "expected_types": sorted(expected_types),
                    "violated_must_not": sorted(violated),
                    "max_conf_exceeded": max_conf_exceeded,
                }
                failures.append(failure_detail)
                print(f"  [FAIL] {case['id']}: actual={sorted(actual_types)}, expected={sorted(expected_types)}, violated={sorted(violated)}", flush=True)

                penalty = abs(case.get("trust_penalty_if_wrong", -10))
                trust_penalties += penalty

                for v_type in violated:
                    false_positives += 1
                    if v_type in ("create_deal", "update_deal", "buying_signal"):
                        critical_fps["Hallucinated Deal"] += 1
                    elif v_type == "merge_contact":
                        critical_fps["Wrong Contact Merge"] += 1
                    elif v_type == "create_followup":
                        critical_fps["Hallucinated Follow-up"] += 1
                    elif v_type == "risk_flag":
                        critical_fps["Hallucinated Risk"] += 1
                    elif v_type == "create_memory":
                        critical_fps["Memory Misclassified"] += 1
                    else:
                        critical_fps["Other Critical FP"] += 1

                if not proposal_match and expected_proposals:
                    missing = expected_types - actual_types
                    false_negatives += len(missing)

                if not contact_match:
                    critical_fps["Wrong Contact Merge"] += 1

    accuracy = (passed / total * 100) if total > 0 else 0
    successes = sum(1 for r in results if r["success"])
    # Exclude cached cases from average latency
    api_successes = [r for r in results if r["success"] and not r.get("cached", False)]
    avg_latency = sum(r["latency"] for r in api_successes) / len(api_successes) if len(api_successes) > 0 else 0

    fp_denominator = false_positives + true_negatives
    fp_rate = (false_positives / fp_denominator * 100) if fp_denominator > 0 else 0

    trust_score = max(0.0, 100.0 - (trust_penalties / total if total > 0 else 0))

    hallucination_rate = (hallucinated_quotes / total_proposals_with_quotes * 100) \
        if total_proposals_with_quotes > 0 else 0

    per_category = {}
    for cat, data in sorted(category_results.items()):
        pct = (data["passed"] / data["total"] * 100) if data["total"] > 0 else 0
        per_category[cat] = {"passed": data["passed"], "total": data["total"], "accuracy": pct}

    return {
        "accuracy": accuracy,
        "fp_rate": fp_rate,
        "trust_score": trust_score,
        "false_positives": false_positives,
        "false_negatives": false_negatives,
        "true_negatives": true_negatives,
        "critical_fps": critical_fps,
        "avg_latency": avg_latency,
        "total_cost": total_cost,
        "passed": passed,
        "total": total,
        "hallucination_rate": hallucination_rate,
        "hallucinated_quotes": hallucinated_quotes,
        "per_category": per_category,
        "failures": failures,
    }


async def main():
    args = sys.argv[1:]
    use_cache = "--no-cache" not in args
    args = [a for a in args if a != "--no-cache"]
    
    prompt_version = "v3"
    if "--prompt" in args:
        p_idx = args.index("--prompt")
        if p_idx + 1 < len(args):
            prompt_version = args[p_idx + 1]
            args.pop(p_idx + 1)
            args.pop(p_idx)
    elif len(args) > 0 and not args[0].startswith("--"):
        prompt_version = args[0]

    prompt_file = f"capture_{prompt_version}.json"
    print(f"Rerir AI Benchmark Suite {prompt_version} — prompt: {prompt_file}", flush=True)
    print(f"Model: {MODEL_NAME} | Temperature: 0 | Cache: {'ENABLED' if use_cache else 'DISABLED'}\n", flush=True)

    if use_cache:
        load_llm_cache()
        print(f"Loaded {len(llm_cache)} entries from LLM cache.", flush=True)

    if prompt_version == "v3.1":
        data_dir = os.path.join(os.path.dirname(__file__), "..", "tests", "data", "v3.1")
    else:
        data_dir = os.path.join(os.path.dirname(__file__), "..", "tests", "data")
    data_files = sorted(glob.glob(os.path.join(data_dir, "*.json")))
    dataset = []
    for df in data_files:
        with open(df, "r", encoding="utf-8") as f:
            content = json.load(f)
            if isinstance(content, list):
                dataset.extend(content)

    template = load_prompt_template(prompt_version)

    print(f"Loaded {len(dataset)} cases across {len(data_files)} files.", flush=True)
    print(f"Prompt: {template['id']} (v{template['version']})\n", flush=True)

    # --- Resumable Execution ---
    results_dir = os.path.join(os.path.dirname(__file__), "..", "results")
    os.makedirs(results_dir, exist_ok=True)
    resume_file = os.path.join(results_dir, f"resume_{MODEL_NAME}_{prompt_version}.jsonl")
    
    results = []
    completed_cases = set()
    
    if os.path.exists(resume_file):
        with open(resume_file, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    res = json.loads(line)
                    results.append(res)
                    completed_cases.add(res["case_id"])
        print(f"Resumed from {resume_file}: {len(completed_cases)} cases already completed.", flush=True)

    with open(resume_file, "a", encoding="utf-8") as f:
        for i, case in enumerate(dataset, 1):
            if case["id"] in completed_cases:
                continue
                
            print(f"[{i}/{len(dataset)}] {case['id']}...", flush=True)
            res = await evaluate_case(case, template, use_cache=use_cache)
            results.append(res)
            
            # Save incrementally
            f.write(json.dumps(res, ensure_ascii=False) + "\n")
            f.flush()

    # Clear the resume file on successful completion of all cases
    if len(results) >= len(dataset):
        try:
            os.remove(resume_file)
        except OSError:
            pass

    metrics = analyze_results(results, dataset)

    if metrics["total"] == 0:
        print("No metrics computed.")
        return

    # ---------- Console Report ----------
    print("\n" + "=" * 60, flush=True)
    print("AI BENCHMARK REPORT", flush=True)
    print("=" * 60, flush=True)
    print(f"Prompt: {template['id']} (v{template['version']})")
    print(f"Model:  {MODEL_NAME}")
    print(f"Cases:  {metrics['total']}")
    print()
    print(f"Overall Accuracy:     {metrics['accuracy']:.1f}% ({metrics['passed']}/{metrics['total']})")
    print(f"Founder Trust Score:  {metrics['trust_score']:.1f} / 100")
    print(f"False Positive Rate:  {metrics['fp_rate']:.1f}% (FP/{metrics['false_positives']}  TN/{metrics['true_negatives']})")
    print(f"Hallucination Rate:   {metrics['hallucination_rate']:.1f}% ({metrics['hallucinated_quotes']} hallucinated quotes)")
    
    cached_count = sum(1 for r in results if r.get("cached", False))
    print(f"Cache Hits:           {cached_count} / {metrics['total']} ({(cached_count/metrics['total']*100 if metrics['total']>0 else 0):.1f}%)")
    
    print(f"Average Latency:      {metrics['avg_latency']:.2f}s (excluding cache hits)")
    print(f"Total Cost:           ${metrics['total_cost']:.4f}")

    print("\n--- Per-Category Accuracy ---")
    for cat, data in sorted(metrics["per_category"].items()):
        bar = "#" * int(data["accuracy"] / 5) + "-" * (20 - int(data["accuracy"] / 5))
        print(f"  {cat:20s} {bar} {data['accuracy']:5.1f}% ({data['passed']}/{data['total']})")

    print("\n--- Critical False Positives ---")
    for fp_type, count in metrics["critical_fps"].items():
        marker = "!" if count > 0 else " "
        print(f"  {marker} {fp_type}: {count}")

    # ---------- Regression Gate ----------
    gates = {
        "Accuracy >= 95%":   metrics["accuracy"] >= 95.0,
        "FP Rate <= 2%":     metrics["fp_rate"] <= 2.0,
        "Trust Score >= 85":  metrics["trust_score"] >= 85.0,
        "Latency <= 15s":    metrics["avg_latency"] <= 15.0,
    }
    gate_passed = all(gates.values())

    print(f"\n--- Regression Gate {prompt_version} ---")
    for gate_name, gate_ok in gates.items():
        print(f"  {'PASS' if gate_ok else 'FAIL'} {gate_name}")
    print(f"\n  Gate: {'PASS' if gate_passed else 'FAIL'}")

    # ---------- Persist Results ----------
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    results_file = os.path.join(results_dir, f"{MODEL_NAME}_{prompt_version}_{timestamp}.json")

    results_payload = {
        "metadata": {
            "model": MODEL_NAME,
            "prompt_id": template["id"],
            "prompt_version": template["version"],
            "prompt_file": f"backend/ai/prompts/{prompt_file}",
            "timestamp": datetime.now().isoformat(),
            "dataset_cases": metrics["total"],
            "temperature": 0,
        },
        "metrics": {k: v for k, v in metrics.items() if k != "failures"},
        "failures": metrics["failures"],
        "raw_outputs": [
            {"case_id": r["case_id"], "output": r["output"], "latency": r["latency"],
             "cost": r["cost"], "error": r["error"]}
            for r in results
        ],
    }

    with open(results_file, "w", encoding="utf-8") as f:
        json.dump(results_payload, f, indent=2, ensure_ascii=False)
    print(f"\nResults saved to {results_file}", flush=True)

    # ---------- Markdown Report ----------
    report_name = os.path.join(results_dir, f"benchmark_{prompt_version}_{timestamp}.md")
    cat_rows = "\n".join(
        f"| {cat} | {d['accuracy']:.1f}% | {d['passed']}/{d['total']} |"
        for cat, d in sorted(metrics["per_category"].items())
    )

    report_content = f"""# AI Benchmark Report: {template['id']}

**Date:** {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
**Prompt:** {template['id']} (v{template['version']})
**Model:** {MODEL_NAME} (temperature=0)
**Cases:** {metrics['total']}

## Performance
| Metric | Value |
|--------|-------|
| Overall Accuracy | {metrics['accuracy']:.1f}% ({metrics['passed']}/{metrics['total']}) |
| Founder Trust Score | {metrics['trust_score']:.1f} / 100 |
| False Positive Rate | {metrics['fp_rate']:.1f}% |
| Hallucination Rate | {metrics['hallucination_rate']:.1f}% |
| Average Latency | {metrics['avg_latency']:.2f}s |
| Total Cost | ${metrics['total_cost']:.4f} |

## Per-Category Accuracy
| Category | Accuracy | Passed |
|----------|----------|--------|
{cat_rows}

## Critical False Positives
| Type | Count |
|------|-------|
| Hallucinated Deal | {metrics['critical_fps']['Hallucinated Deal']} |
| Wrong Contact Merge | {metrics['critical_fps']['Wrong Contact Merge']} |
| Hallucinated Follow-up | {metrics['critical_fps']['Hallucinated Follow-up']} |
| Hallucinated Risk | {metrics['critical_fps']['Hallucinated Risk']} |
| Memory Misclassified | {metrics['critical_fps']['Memory Misclassified']} |
| Other Critical FP | {metrics['critical_fps']['Other Critical FP']} |

## Regression Gate {prompt_version}
| Gate | Status |
|------|--------|
| Accuracy >= 95% | {'PASS' if gates['Accuracy >= 95%'] else 'FAIL'} ({metrics['accuracy']:.1f}%) |
| FP Rate <= 2% | {'PASS' if gates['FP Rate <= 2%'] else 'FAIL'} ({metrics['fp_rate']:.1f}%) |
| Trust Score >= 85 | {'PASS' if gates['Trust Score >= 85'] else 'FAIL'} ({metrics['trust_score']:.1f}) |
| Latency <= 15s | {'PASS' if gates['Latency <= 15s'] else 'FAIL'} ({metrics['avg_latency']:.2f}s) |

**Gate: {'PASS' if gate_passed else 'FAIL'}**
"""

    with open(report_name, "w", encoding="utf-8") as f:
        f.write(report_content)
    print(f"Report saved to {report_name}", flush=True)

    sys.exit(0 if gate_passed else 1)


if __name__ == "__main__":
    asyncio.run(main())
