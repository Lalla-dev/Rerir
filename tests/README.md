# Rerir AI Evaluation Framework

The AI Evaluation Framework is the primary evaluation and quality gate for the Rerir Capture Engine. It is designed to be highly reliable, resumable, and model-agnostic to ensure every prompt revision is mathematically justified.

## Core Principles
1. **Single Source of Truth**: The evaluation framework uses the exact same `prompt_builder.py` as production. There is zero drift between what is tested and what is deployed.
2. **Deterministic Execution**: All benchmarks are run with `temperature=0` to ensure reproducibility.
3. **Resiliency & LLM Cache**: Evaluates are backed by an aggressive SHA-256 caching layer and exponential backoff. This ensures developer velocity is not bottlenecked by LLM rate limits and costs are minimized.
4. **Data-Driven Gating**: A prompt cannot be promoted to production unless it passes the strict Regression Gate (95% Accuracy, <2% FP Rate).

## Directory Structure
- `scripts/run_ai_evals.py`: The core evaluation runner.
- `tests/data/`: The Golden Dataset, split by category (Negative, Positive, Relationship Memory, etc.).
- `backend/ai/prompts/`: The versioned prompt definitions (`capture_v3.json`, etc.).
- `results/`: Output directory containing JSON payloads, markdown reports, and the `.llm_cache.json`.

## Running the Benchmark

You can run the benchmark locally at any time. It will automatically load the `.env` file and use the `GEMINI_API_KEY`.

```bash
# Run the benchmark against the latest prompt (v3)
python scripts/run_ai_evals.py v3

# Run the benchmark and bypass the LLM cache
python scripts/run_ai_evals.py v3 --no-cache
```

## The LLM Cache
The runner uses a local `.llm_cache.json` to prevent re-evaluating unchanged cases. 

**Invalidation**: The cache key is generated using compound SHA-256 hashing:
```
prompt_hash = SHA-256(Raw Prompt Text)
cache_key   = SHA-256(Model Name + "_" + Prompt Version + "_" + Case ID + "_" + prompt_hash)
```
Both the raw prompt text and the compound key use SHA-256 (no MD5). Because the actual prompt text is hashed, **any change to the JSON prompt template or the prompt builder logic will automatically invalidate the cache**. You never need to manually clear it.

## Adding Benchmark Cases
To expand the Golden Dataset, add new `.json` files to `tests/data/`. Each case must strictly adhere to the v2 Schema:
```json
{
  "id": "D1_noise_newsletter_07",
  "category": "D1_noise_newsletter",
  "input": {
    "input_type": "email",
    "source": "gmail",
    "content": "...",
    "existing_contacts": []
  },
  "expected_output": {
    "contact_name": null,
    "proposals": [],
    "must_not_contain": ["create_contact", "log_interaction"]
  },
  "trust_penalty_if_wrong": -15
}
```

## Model Configuration
The evaluation runner currently executes benchmarks against `gemini-2.5-flash` (configured via `MODEL_NAME` in `scripts/run_ai_evals.py`). CLI arguments select the prompt version (e.g. `python scripts/run_ai_evals.py v3` or `v1`) and cache behavior (`--no-cache`); model selection is not switched via CLI flags. Token pricing for accounting is defined in `COST_TABLE` (with rates for `gemini-2.5-flash`, `gemini-1.5-flash`, and `gemini-2.5-pro`).
