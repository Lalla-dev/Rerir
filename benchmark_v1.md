# AI Benchmark Report: capture_v1_trust_1
    
**Date:** 2026-07-27 23:50:39
**Prompt Version:** 1.0.0
**Model:** gemini-2.5-flash

## Provider Metadata
```json
{
  "model": "gemini-2.5-flash",
  "prompt_version": "capture_v1_trust_1",
  "prompt_file": "backend/ai/prompts/capture_v1.json",
  "evaluation_timestamp": "2026-07-27T18:20:39.827906Z",
  "dataset_cases": 39
}
```

## Performance Metrics
- **Overall Accuracy:** 0.00% (0/39 passed)
- **Founder Trust Score:** 81.6 / 100
- **False Positive Rate:** 20.51%
- **Total False Positives:** 8
- **Total False Negatives:** 32
- **Average Latency:** 1.92s
- **Total Cost:** $0.0012

## Critical False Positives Breakdown
| False Positive Type | Count |
|---|---|
| Hallucinated Deal | 2 |
| Wrong Contact Merge | 0 |
| Hallucinated Follow-up | 1 |
| Hallucinated Risk | 1 |
| Memory Misclassified | 0 |
| Other Critical FP | 4 |

## Regression Gate v2
- **Accuracy Target (>= 95%):** ❌ FAIL (0.00%)
- **FP Rate Target (<= 2%):** ❌ FAIL (20.51%)
- **Trust Score Target (>= 85):** ❌ FAIL (81.6)
- **Latency Target (<= 15s):** ✅ PASS (1.92s)

**Gate Status:** ❌ FAIL
