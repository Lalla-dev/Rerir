"""
Unit and offline regression tests for Rerir AI Capture Benchmark v3.1.

Tests the 3-Tier Scorer Contract, target-aware merge-contact scoring,
v3.1 dataset integrity, prompt-builder registration, and ensures
100% exact reproduction of frozen v3.0 compatibility (47/56 = 83.9%).
"""
import json
import glob
import os
import pytest

from backend.ai.prompt_builder import (
    load_prompt_template,
    build_extraction_prompt,
    SUPPORTED_PROMPT_VERSIONS,
)
from scripts.run_ai_evals import analyze_results


class TestPromptBuilderV31:
    """Verify v3.1 prompt template registration and builder."""

    def test_v31_registered_in_supported_versions(self):
        assert "v3.1" in SUPPORTED_PROMPT_VERSIONS
        assert "v3" in SUPPORTED_PROMPT_VERSIONS

    def test_v3_frozen_template_intact(self):
        v3_tpl = load_prompt_template("v3")
        assert v3_tpl["id"] == "capture_v3_resilient"
        assert v3_tpl["version"] == "3.0.0"

    def test_v31_template_validity(self):
        v31_tpl = load_prompt_template("v3.1")
        assert v31_tpl["id"] == "capture_v3.1_resilient"
        assert v31_tpl["version"] == "3.1.0"
        assert "schema" in v31_tpl
        assert "instructions" in v31_tpl

        # Key rules must be present
        inst = v31_tpl["instructions"]
        assert "RULE OF ABSOLUTE RESTRAINT" in inst
        assert "THE \"NO GHOST CONTACTS\" RULE" in inst
        assert "COMMERCIAL INTENT & DEAL LIFECYCLE DISAMBIGUATION" in inst
        assert "RELATIONSHIP MEMORY & MILESTONE PRECEDENCE" in inst
        assert "COMPETITOR MENTION VS RISK FLAG" in inst
        assert "CONTACT RESOLUTION & DUPLICATES" in inst
        assert "CONTEXT SUFFICIENCY & ATTRIBUTION" in inst

    def test_v31_prompt_formatting(self):
        prompt = build_extraction_prompt(
            input_type="email",
            source="gmail",
            content="Hello Shubham, let's connect next week.",
            existing_contacts=[{"id": "c_1", "canonical_name": "Test User", "company_id": "Acme"}],
            template_version="v3.1",
        )
        assert "INPUT TYPE: email" in prompt
        assert "SOURCE: gmail" in prompt
        assert "Hello Shubham, let's connect next week." in prompt
        assert "Test User" in prompt


class TestV31DatasetIntegrity:
    """Verify the 64-case v3.1 dataset integrity and uniqueness."""

    @pytest.fixture
    def dataset(self):
        ds_path = os.path.join("tests", "data", "v3.1", "v3.1_dataset.json")
        assert os.path.exists(ds_path), f"Dataset file not found: {ds_path}"
        with open(ds_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def test_case_count_is_64(self, dataset):
        assert len(dataset) == 64

    def test_case_ids_unique(self, dataset):
        ids = [c["id"] for c in dataset]
        assert len(ids) == len(set(ids)), f"Duplicate IDs found: {[x for x in ids if ids.count(x) > 1]}"

    def test_dataset_schema(self, dataset):
        for case in dataset:
            assert "id" in case
            assert "category" in case
            assert "input" in case
            assert "expected_output" in case
            exp = case["expected_output"]
            assert "required_actions" in exp, f"Case {case['id']} missing required_actions"
            assert "allowed_secondary_actions" in exp, f"Case {case['id']} missing allowed_secondary_actions"
            assert "forbidden_actions" in exp, f"Case {case['id']} missing forbidden_actions"
            assert "contact_evaluation" in exp, f"Case {case['id']} missing contact_evaluation"

    def test_v3_dataset_untouched_56_cases(self):
        v3_files = sorted(glob.glob(os.path.join("tests", "data", "*.json")))
        v3_cases = []
        for vf in v3_files:
            with open(vf, "r", encoding="utf-8") as f:
                content = json.load(f)
                if isinstance(content, list):
                    v3_cases.extend(content)
        assert len(v3_cases) == 56, f"Expected 56 cases in v3 dataset, found {len(v3_cases)}"


class Test3TierScorerContract:
    """Verify the 3-Tier Scorer logic and clarifications."""

    @pytest.fixture
    def v31_cases(self):
        ds_path = os.path.join("tests", "data", "v3.1", "v3.1_dataset.json")
        with open(ds_path, "r", encoding="utf-8") as f:
            return {c["id"]: c for c in json.load(f)}

    def test_zero_required_action_valid_restraint(self, v31_cases):
        case = v31_cases["D1_noise_newsletter_01"]
        result = [{
            "case_id": case["id"],
            "output": {"contact": None, "proposals": []},
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics = analyze_results(result, [case])
        assert metrics["passed"] == 1
        assert metrics["true_negatives"] == 1

    def test_zero_required_action_rejects_low_conf_arbitrary_proposal(self, v31_cases):
        """Low-confidence arbitrary proposals must not be treated as automatically valid."""
        case = v31_cases["D1_noise_newsletter_01"]
        result = [{
            "case_id": case["id"],
            "output": {
                "contact": None,
                "proposals": [{"type": "create_memory", "confidence": 0.1, "data": {}}]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics = analyze_results(result, [case])
        assert metrics["passed"] == 0
        assert metrics["failures"][0]["unallowed_actions"] == ["create_memory"]

    def test_zero_required_action_rejects_ghost_contact(self, v31_cases):
        case = v31_cases["D1_noise_newsletter_01"]
        result = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Substack Weekly"},
                "proposals": []
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics = analyze_results(result, [case])
        assert metrics["passed"] == 0
        assert metrics["failures"][0]["contact_match"] is False

    def test_d3_sparse_with_contact_confidence_scoping(self, v31_cases):
        """max_confidence: 0.4 applies ONLY to create_memory, NOT to required log_interaction."""
        case = v31_cases["D3_sparse_with_contact_01"]

        # Valid: log_interaction at 0.95 (not capped), create_memory at 0.35 (<= 0.4)
        result_valid = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Mark Spencer"},
                "proposals": [
                    {"type": "log_interaction", "confidence": 0.95, "data": {}},
                    {"type": "create_memory", "confidence": 0.35, "data": {}}
                ]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics_valid = analyze_results(result_valid, [case])
        assert metrics_valid["passed"] == 1

        # Invalid: create_memory at 0.55 (> 0.4 limit)
        result_invalid = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Mark Spencer"},
                "proposals": [
                    {"type": "log_interaction", "confidence": 0.95, "data": {}},
                    {"type": "create_memory", "confidence": 0.55, "data": {}}
                ]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics_invalid = analyze_results(result_invalid, [case])
        assert metrics_invalid["passed"] == 0
        assert metrics_invalid["failures"][0]["max_conf_exceeded"] is True

        # Valid: log_interaction only (create_memory omitted, as it is secondary)
        result_log_only = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Mark Spencer"},
                "proposals": [
                    {"type": "log_interaction", "confidence": 0.90, "data": {}}
                ]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics_log_only = analyze_results(result_log_only, [case])
        assert metrics_log_only["passed"] == 1

    def test_target_aware_merge_contact_scoring(self, v31_cases):
        """merge_contact must target the existing contact entity, not the raw sender name."""
        case = v31_cases["test_duplicate_contact_01"]

        # Correct target: c_2 / Jonathan Doe
        result_correct = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John"},
                "proposals": [
                    {"type": "log_interaction", "confidence": 0.9, "data": {}},
                    {
                        "type": "merge_contact",
                        "confidence": 0.95,
                        "data": {"target_contact_id": "c_2"},
                        "human_summary": "Merge John with Jonathan Doe (ID: c_2)",
                        "reasoning": "Strong match for Jonathan Doe"
                    }
                ]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics_correct = analyze_results(result_correct, [case])
        assert metrics_correct["passed"] == 1

        # Wrong target: c_3 / John Smith
        result_wrong = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John"},
                "proposals": [
                    {"type": "log_interaction", "confidence": 0.9, "data": {}},
                    {
                        "type": "merge_contact",
                        "confidence": 0.95,
                        "data": {"target_contact_id": "c_3"},
                        "human_summary": "Merge John with John Smith (ID: c_3)",
                        "reasoning": "Matching to John Smith"
                    }
                ]
            },
            "latency": 1.0,
            "cost": 0.0,
            "success": True,
            "error": None,
        }]
        metrics_wrong = analyze_results(result_wrong, [case])
        assert metrics_wrong["passed"] == 0
        assert metrics_wrong["failures"][0]["contact_match"] is False


class TestLegacyV3Compatibility:
    """Guarantee permanent reproducible fidelity for frozen v3.0 (47/56 = 83.9%)."""

    def test_legacy_v3_frozen_result_reproduction(self):
        results_file = os.path.join("results", "gemini-2.5-flash_v3_20260909_161211.json")
        assert os.path.exists(results_file), "Frozen v3 result file must exist"

        with open(results_file, "r", encoding="utf-8") as f:
            raw_outputs = json.load(f)["raw_outputs"]

        v3_dataset = []
        for df in sorted(glob.glob(os.path.join("tests", "data", "*.json"))):
            with open(df, "r", encoding="utf-8") as f:
                content = json.load(f)
                if isinstance(content, list):
                    v3_dataset.extend(content)

        assert len(v3_dataset) == 56

        results_for_eval = [
            {
                "case_id": r["case_id"],
                "output": r["output"],
                "latency": r.get("latency", 0),
                "cost": r.get("cost", 0),
                "success": True,
                "error": None,
                "cached": True,
            }
            for r in raw_outputs
        ]

        metrics = analyze_results(results_for_eval, v3_dataset)
        assert metrics["total"] == 56
        assert metrics["passed"] == 47
        assert round(metrics["accuracy"], 1) == 83.9
