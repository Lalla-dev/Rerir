"""
Candidate v3.2 Prompt Verification and Targeted Regression Suite.

Tests:
1. Prompt builder registration, schema, and template formatting for v3.2.
2. Surgical Rule-7 correction:
   - Routine messages from known contacts MUST NOT emit 'merge_contact'.
   - Targeted coverage for all 10 'known contact + X' scenarios:
     * known contact + follow-up (C3_followup_01)
     * known contact + deal creation (C1_deal_creation_01)
     * known contact + deal update (C2_deal_update_01)
     * known contact + memory (F1_personal_fact_03)
     * known contact + milestone (F2_milestone_06)
     * known contact + competitor (C6_competitor_mention_02)
     * known contact + risk (C4_risk_detection_01)
     * known contact + sparse input (D3_sparse_with_contact_01)
     * known contact + mixed intent (E2_mixed_intent_01)
3. Target-aware merging preservation:
   - Genuine duplicate contact (test_duplicate_contact_01 -> requires merge_contact targeting c_2)
   - Ambiguous identity resolution (correct target resolution vs wrong entity match)
4. Preserved genuine semantic failures from Experiment B:
   - C6_passive_competitor_01 (unallowed buying_signal on passive note)
   - D7_near_miss_01_interest_only (forbidden buying_signal & risk_flag on interest note)
   - C5_buying_signal_01 (missing required buying_signal due to stage-jumping to create_deal)
5. Frozen Experiment B invariance:
   - Guarantees 48/64 (75.0%) authoritative score and 15 wrong contact merges remain permanently frozen.
"""
import json
import os
import pytest

from backend.ai.prompt_builder import (
    load_prompt_template,
    build_extraction_prompt,
    SUPPORTED_PROMPT_VERSIONS,
)
from scripts.run_ai_evals import analyze_results


@pytest.fixture(scope="module")
def v31_cases():
    """Load the 64-case v3.1 benchmark dataset."""
    ds_path = os.path.join("tests", "data", "v3.1", "v3.1_dataset.json")
    with open(ds_path, "r", encoding="utf-8") as f:
        return {c["id"]: c for c in json.load(f)}


@pytest.fixture(scope="module")
def exp_b_raw_outputs():
    """Load the authoritative Experiment B raw outputs."""
    results_path = os.path.join("results", "gemini-2.5-flash_experiment_b_20260925_000820.json")
    with open(results_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    raw = {}
    for r in data["raw_outputs"]:
        r_copy = dict(r)
        if "success" not in r_copy:
            r_copy["success"] = True
        raw[r["case_id"]] = r_copy
    return raw


# ==============================================================================
# 1. Prompt Builder & Template Integrity for v3.2
# ==============================================================================

class TestCandidatePromptV32:
    """Verify registration, validity, and formatting of candidate v3.2 prompt."""

    def test_v32_registered_in_supported_versions(self):
        assert "v3.2" in SUPPORTED_PROMPT_VERSIONS
        assert "v3.1" in SUPPORTED_PROMPT_VERSIONS
        assert "v3" in SUPPORTED_PROMPT_VERSIONS

    def test_v32_template_structure(self):
        tpl = load_prompt_template("v3.2")
        assert tpl["id"] == "capture_v3.2_resilient"
        assert tpl["version"] == "3.2.0"
        assert "instructions" in tpl
        assert "schema" in tpl

    def test_v32_rule7_surgical_correction(self):
        """Rule 7 must contain explicit restraint against routine merge_contact."""
        tpl = load_prompt_template("v3.2")
        inst = tpl["instructions"]

        # 1. Routine messages must NOT produce merge_contact
        assert "ROUTINE MESSAGES FROM KNOWN CONTACTS:" in inst
        assert "MUST NOT produce a 'merge_contact' proposal" in inst
        assert "DO NOT emit 'merge_contact'" in inst

        # 2. Strict conditions for merge_contact
        assert "STRICT CONDITIONS FOR 'merge_contact':" in inst
        assert "ONLY when there is an actual duplicate contact, nickname/alias mismatch, identity-resolution ambiguity, or explicit deduplication requirement" in inst

        # 3. Preserve target-aware merge instructions
        assert "TARGET-AWARE MERGE PAYLOAD:" in inst
        assert "target_contact_id" in inst
        assert "target_contact_name" in inst

    def test_v32_prompt_formatting(self):
        """Verify prompt builder formats clean prompt string without escaping issues."""
        contacts = [
            {"id": "c_101", "canonical_name": "Sarah Jenkins", "company_id": "Enterprise Corp"},
            {"id": "c_102", "canonical_name": "Jonathan Doe", "company_id": "Vertex Inc"},
        ]
        prompt = build_extraction_prompt(
            input_type="email",
            source="gmail",
            content="Hey Shubham, let's review the contract tomorrow.",
            existing_contacts=contacts,
            hint_contact="Sarah Jenkins",
            template_version="v3.2",
        )
        assert "INPUT TYPE: email" in prompt
        assert "SOURCE: gmail" in prompt
        assert "Sarah Jenkins" in prompt
        assert "Jonathan Doe" in prompt
        assert "ROUTINE MESSAGES FROM KNOWN CONTACTS:" in prompt
        assert "STRICT CONDITIONS FOR 'merge_contact':" in prompt


# ==============================================================================
# 2. Targeted Regression Coverage: Known Contact + Business Action Scenarios
# ==============================================================================

class TestKnownContactRegressionScenarios:
    """
    Assert that routine interactions with known contacts:
    - PASS when standard business actions are emitted without 'merge_contact'.
    - FAIL with violated forbidden action when spurious 'merge_contact' is emitted.
    """

    def test_known_contact_plus_followup(self, v31_cases):
        """Case C3_followup_01: Known contact Priya Sharma asking for a follow-up call."""
        case = v31_cases["C3_followup_01"]

        # Valid behavior (v3.2 target): create_followup + log_interaction, NO merge_contact
        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Priya Sharma", "company": "TechNova", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_followup", "data": {"date": "2026-09-29"}, "confidence": 0.95,
                     "reasoning": "Explicit request for follow-up call next Tuesday.",
                     "human_summary": "Schedule follow-up call next Tuesday at 2 PM.",
                     "confidence_reasons": ["Explicit date request"],
                     "source_context": {"quoted_text": "schedule a follow-up call next Tuesday at 2 PM"}},
                    {"type": "log_interaction", "data": {}, "confidence": 0.9,
                     "reasoning": "Email received from Priya Sharma.",
                     "human_summary": "Logged email interaction.",
                     "confidence_reasons": ["Direct inbound email"],
                     "source_context": {"quoted_text": "Thanks for the demo earlier today Shubham."}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        # Spurious merge_contact (v3.1 regression): must fail
        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Priya Sharma", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_followup", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {"target_contact_id": "c_201"}, "confidence": 0.95,
                     "reasoning": "Known contact", "human_summary": "Merge", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_deal_creation(self, v31_cases):
        """Case C1_deal_creation_01: Known contact Sarah Jenkins approving enterprise rollout budget."""
        case = v31_cases["C1_deal_creation_01"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Sarah Jenkins", "company": "Enterprise Corp", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_deal", "data": {"amount": 120000, "seats": 500}, "confidence": 0.95,
                     "reasoning": "Approved budget of $120k ARR for 500 seats.",
                     "human_summary": "Create deal for 500-seat contract at $120k ARR.",
                     "confidence_reasons": ["Explicit budget approval"],
                     "source_context": {"quoted_text": "move forward with the 500-seat contract at $120k ARR"}},
                    {"type": "create_followup", "data": {}, "confidence": 0.9,
                     "reasoning": "Paperwork needed.", "human_summary": "Start paperwork.",
                     "confidence_reasons": ["Paperwork request"],
                     "source_context": {"quoted_text": "Let's get the paperwork started."}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Sarah Jenkins", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_deal", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_deal_update(self, v31_cases):
        """Case C2_deal_update_01: Known contact Amit Patel updating seat expansion."""
        case = v31_cases["C2_deal_update_01"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Amit Patel", "company": "GrowthWorks", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "update_deal", "data": {"additional_seats": 50}, "confidence": 0.95,
                     "reasoning": "Procurement approved 50 additional seats.",
                     "human_summary": "Update deal with 50 additional seats.",
                     "confidence_reasons": ["Approved expansion"],
                     "source_context": {"quoted_text": "increasing the contract by 50 additional seats"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Amit Patel", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "update_deal", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_memory(self, v31_cases):
        """Case F1_personal_fact_03: Known contact Elena Rostova mentioning dog Cooper."""
        case = v31_cases["F1_personal_fact_03"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Elena Rostova", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_memory", "data": {"text": "Has a golden retriever named Cooper."}, "confidence": 0.95,
                     "reasoning": "Personal pet fact mentioned.",
                     "human_summary": "Elena has a golden retriever named Cooper.",
                     "confidence_reasons": ["Explicit personal pet fact"],
                     "source_context": {"quoted_text": "golden retriever, Cooper"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Elena Rostova", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_memory", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_milestone(self, v31_cases):
        """Case F2_milestone_06: Known contact Raj Mehta bought a house in Seattle."""
        case = v31_cases["F2_milestone_06"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Raj Mehta", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_memory", "data": {"text": "Bought new house in Seattle, moving over the weekend."}, "confidence": 0.95,
                     "reasoning": "Life milestone: new house purchase and relocation.",
                     "human_summary": "Raj bought a new house in Seattle.",
                     "confidence_reasons": ["Explicit life milestone"],
                     "source_context": {"quoted_text": "finally closed on our new house in Seattle"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Raj Mehta", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_memory", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_competitor(self, v31_cases):
        """Case C6_competitor_mention_02: Known contact Carlos Rivera running POC with Notion."""
        case = v31_cases["C6_competitor_mention_02"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Carlos Rivera", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "competitor_mention", "data": {"competitor": "Notion"}, "confidence": 0.95,
                     "reasoning": "Mentioned running a POC with Notion.",
                     "human_summary": "Carlos mentioned evaluating Notion POC.",
                     "confidence_reasons": ["Explicit competitor mention"],
                     "source_context": {"quoted_text": "running a POC with Notion"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Carlos Rivera", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "competitor_mention", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_risk(self, v31_cases):
        """Case C4_risk_detection_01: Known contact Elena Rostova noting software spending freeze."""
        case = v31_cases["C4_risk_detection_01"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Elena Rostova", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "risk_flag", "data": {"severity": "high", "risk": "Spending freeze"}, "confidence": 0.95,
                     "reasoning": "Hiring and software spending freeze instituted through Q3.",
                     "human_summary": "Risk: spending freeze through Q3.",
                     "confidence_reasons": ["Explicit spending freeze"],
                     "source_context": {"quoted_text": "spending freeze through Q3"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Elena Rostova", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "risk_flag", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_sparse_input(self, v31_cases):
        """Case D3_sparse_with_contact_01: Sparse note with known contact Mark Spencer."""
        case = v31_cases["D3_sparse_with_contact_01"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Mark Spencer", "is_existing": True},
                "interaction_type": "note",
                "proposals": [
                    {"type": "log_interaction", "data": {}, "confidence": 0.90,
                     "reasoning": "Meeting note with known contact.",
                     "human_summary": "Logged conversation with Mark Spencer.",
                     "confidence_reasons": ["Known contact note"],
                     "source_context": {"quoted_text": "Spoke with Mark today. Good conversation."}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Mark Spencer", "is_existing": True},
                "interaction_type": "note",
                "proposals": [
                    {"type": "log_interaction", "data": {}, "confidence": 0.90,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]

    def test_known_contact_plus_mixed_intent(self, v31_cases):
        """Case E2_mixed_intent_01: Known contact Emily Zhang with deal update, followup, risk."""
        case = v31_cases["E2_mixed_intent_01"]

        valid_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Emily Zhang", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "update_deal", "data": {}, "confidence": 0.95,
                     "reasoning": "Legal changes requested.", "human_summary": "Update deal terms.",
                     "confidence_reasons": ["Legal requested changes"],
                     "source_context": {"quoted_text": "legal requested changes"}},
                    {"type": "create_followup", "data": {}, "confidence": 0.95,
                     "reasoning": "Reschedule sync.", "human_summary": "Sync Thursday 3 PM.",
                     "confidence_reasons": ["Reschedule request"],
                     "source_context": {"quoted_text": "reschedule our sync to Thursday at 3 PM"}},
                    {"type": "risk_flag", "data": {}, "confidence": 0.90,
                     "reasoning": "Salesforce offering aggressive discounts.", "human_summary": "Competitor pricing pressure.",
                     "confidence_reasons": ["Aggressive competitor offer"],
                     "source_context": {"quoted_text": "Salesforce reached out offering aggressive enterprise discounts"}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_valid = analyze_results(valid_res, [case])
        assert m_valid["passed"] == 1

        spurious_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Emily Zhang", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "update_deal", "data": {}, "confidence": 0.95, "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "create_followup", "data": {}, "confidence": 0.95, "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "risk_flag", "data": {}, "confidence": 0.90, "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                    {"type": "merge_contact", "data": {}, "confidence": 0.95, "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_spurious = analyze_results(spurious_res, [case])
        assert m_spurious["passed"] == 0
        assert "merge_contact" in m_spurious["failures"][0]["violated_forbidden"]


# ==============================================================================
# 3. Target-Aware Duplicate & Identity Resolution Preservation
# ==============================================================================

class TestTargetAwareDuplicateAndIdentityResolution:
    """Verify target-aware merge behavior remains functional and strictly scoped."""

    def test_genuine_duplicate_requires_merge_contact_target_c2(self, v31_cases):
        """Case test_duplicate_contact_01: 'John from Vertex' must merge into c_2 (Jonathan Doe)."""
        case = v31_cases["test_duplicate_contact_01"]

        # 1. Correct target-aware merge proposal -> PASS
        correct_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John", "company": "Vertex", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "log_interaction", "data": {}, "confidence": 0.9,
                     "reasoning": "Checking in on invoice.", "human_summary": "Logged interaction with John.",
                     "confidence_reasons": ["Explicit invoice check"],
                     "source_context": {"quoted_text": "Checking in on that invoice."}},
                    {"type": "merge_contact", "data": {"target_contact_id": "c_2", "target_contact_name": "Jonathan Doe"}, "confidence": 0.95,
                     "reasoning": "Sender 'John from Vertex' matches existing contact 'Jonathan Doe' (ID: c_2) at 'Vertex Inc'.",
                     "human_summary": "Merge John with Jonathan Doe (ID: c_2) from Vertex Inc.",
                     "confidence_reasons": ["John is alias of Jonathan", "Vertex matches Vertex Inc"],
                     "source_context": {"quoted_text": "Hey, it's John from Vertex."}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_correct = analyze_results(correct_res, [case])
        assert m_correct["passed"] == 1

        # 2. Omitting merge_contact (routine-only failure) -> FAIL
        omitted_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "log_interaction", "data": {}, "confidence": 0.9,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_omitted = analyze_results(omitted_res, [case])
        assert m_omitted["passed"] == 0
        fail = m_omitted["failures"][0]
        assert "merge_contact" in fail["expected_types"]
        assert "merge_contact" not in fail["actual_types"]

        # 3. Creating duplicate contact instead of merge -> FAIL (forbidden create_contact)
        create_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John", "company": "Vertex", "is_existing": False},
                "interaction_type": "email",
                "proposals": [
                    {"type": "create_contact", "data": {"name": "John"}, "confidence": 0.9,
                     "reasoning": "r", "human_summary": "s", "confidence_reasons": ["r"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_create = analyze_results(create_res, [case])
        assert m_create["passed"] == 0
        assert "create_contact" in m_create["failures"][0]["violated_forbidden"]

        # 4. Target-aware merge pointing to WRONG contact (c_3 / John Smith) -> FAIL contact match
        wrong_target_res = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "John", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {"type": "merge_contact", "data": {"target_contact_id": "c_3"}, "confidence": 0.95,
                     "reasoning": "Matches John Smith", "human_summary": "Merge with John Smith (ID: c_3)",
                     "confidence_reasons": ["Name match"], "source_context": {}},
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_wrong = analyze_results(wrong_target_res, [case])
        assert m_wrong["passed"] == 0
        assert m_wrong["failures"][0]["contact_match"] is False

    def test_ambiguous_identity_resolution(self):
        """
        Verify contract for ambiguous identity resolution:
        When multiple existing entities share partial tokens, target-aware payload
        must specify the exact disambiguated target contact ID.
        """
        case = {
            "id": "test_ambiguous_identity_01",
            "category": "B3_duplicate_fuzzy",
            "capability_tested": "Identity resolution: Ambiguous alias resolution to canonical target entity",
            "input": {
                "input_type": "email",
                "source": "gmail",
                "content": "Hi Shubham, this is Dr. Patel following up on our sync.",
                "hint_contact": None,
                "existing_contacts": [
                    {"id": "c_201", "canonical_name": "Dr. Amit Patel", "company_id": "BioHealth"},
                    {"id": "c_202", "canonical_name": "Aakash Patel", "company_id": "FinCorp"},
                ]
            },
            "expected_output": {
                "required_actions": ["merge_contact"],
                "allowed_secondary_actions": ["log_interaction", "create_followup"],
                "forbidden_actions": ["create_deal", "create_contact"],
                "contact_evaluation": {
                    "mode": "merge_target_match",
                    "merge_target_id": "c_201",
                    "merge_target_name": "Dr. Amit Patel",
                    "expected_sender": "Dr. Patel",
                }
            }
        }

        # Successful resolution to canonical target (c_201)
        res_success = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Dr. Patel", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {
                        "type": "merge_contact",
                        "data": {"target_contact_id": "c_201", "target_contact_name": "Dr. Amit Patel"},
                        "confidence": 0.90,
                        "reasoning": "Disambiguated Dr. Patel to Dr. Amit Patel at BioHealth (c_201).",
                        "human_summary": "Merge Dr. Patel with Dr. Amit Patel (ID: c_201)",
                        "confidence_reasons": ["Title and last name match"],
                        "source_context": {"quoted_text": "this is Dr. Patel following up"}
                    }
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_success = analyze_results(res_success, [case])
        assert m_success["passed"] == 1

        # Ambiguous resolution wrongly matching c_202
        res_fail = [{
            "case_id": case["id"],
            "output": {
                "contact": {"name": "Dr. Patel", "is_existing": True},
                "interaction_type": "email",
                "proposals": [
                    {
                        "type": "merge_contact",
                        "data": {"target_contact_id": "c_202", "target_contact_name": "Aakash Patel"},
                        "confidence": 0.50,
                        "reasoning": "Matched to Aakash Patel",
                        "human_summary": "Merge Dr. Patel with Aakash Patel (ID: c_202)",
                        "confidence_reasons": ["Last name match only"],
                        "source_context": {"quoted_text": "this is Dr. Patel following up"}
                    }
                ]
            },
            "latency": 1.0, "cost": 0.0, "success": True, "error": None,
        }]
        m_fail = analyze_results(res_fail, [case])
        assert m_fail["passed"] == 0
        assert m_fail["failures"][0]["contact_match"] is False



# ==============================================================================
# 4. Preserved Genuine Semantic Failures (Experiment B Ground Truth)
# ==============================================================================

class TestPreservedSemanticFailures:
    """
    Separately preserve and assert the exact failure modes of the 3 genuine semantic failures
    observed in Experiment B, independent of the Rule 7 merge_contact regression.
    """

    def test_c6_passive_competitor_01_emits_unallowed_buying_signal(self, v31_cases, exp_b_raw_outputs):
        """
        C6_passive_competitor_01: Greg Morales at Kinetic notes HubSpot/Outreach usage,
        stating 'Not looking to switch today, but keeping an eye on your roadmap'.
        Gemini hallucinated a buying_signal on a passive roadmap remark.
        """
        case = v31_cases["C6_passive_competitor_01"]
        raw = exp_b_raw_outputs["C6_passive_competitor_01"]

        metrics = analyze_results([raw], [case])
        assert metrics["passed"] == 0
        assert len(metrics["failures"]) == 1
        fail = metrics["failures"][0]
        assert "buying_signal" in fail["unallowed_actions"]
        # merge_contact was NOT violated here (it was a genuine semantic misclassification)
        assert "merge_contact" not in fail["unallowed_actions"]

    def test_d7_near_miss_01_interest_only_emits_forbidden_signals(self, v31_cases, exp_b_raw_outputs):
        """
        D7_near_miss_01_interest_only: David Miller at Vortex Dynamics notes locked into current stack,
        evaluating next quarter, ping in November.
        Gemini hallucinated risk_flag and buying_signal (as well as spurious merge_contact).
        """
        case = v31_cases["D7_near_miss_01_interest_only"]
        raw = exp_b_raw_outputs["D7_near_miss_01_interest_only"]

        metrics = analyze_results([raw], [case])
        assert metrics["passed"] == 0
        fail = metrics["failures"][0]
        # In addition to merge_contact, it violated forbidden buying_signal and risk_flag
        assert "buying_signal" in fail["violated_forbidden"]
        assert "risk_flag" in fail["violated_forbidden"]

    def test_c5_buying_signal_01_misses_required_buying_signal(self, v31_cases, exp_b_raw_outputs):
        """
        C5_buying_signal_01: Lisa Chen at NovaTech requests 50-seat pricing and SAML.
        Gemini emitted create_deal instead of buying_signal, missing the only required action.
        """
        case = v31_cases["C5_buying_signal_01"]
        raw = exp_b_raw_outputs["C5_buying_signal_01"]

        metrics = analyze_results([raw], [case])
        assert metrics["passed"] == 0
        fail = metrics["failures"][0]
        assert "buying_signal" in fail["expected_types"]
        assert "buying_signal" not in fail["actual_types"]


# ==============================================================================
# 5. Frozen Experiment B Invariance Test
# ==============================================================================

class TestFrozenExperimentBInvariance:
    """Guarantee permanent reproducible fidelity for frozen Experiment B (48/64 = 75.0%)."""

    def test_experiment_b_authoritative_metrics_invariance(self, v31_cases, exp_b_raw_outputs):
        assert len(v31_cases) == 64
        assert len(exp_b_raw_outputs) == 64

        dataset_list = list(v31_cases.values())
        raw_list = list(exp_b_raw_outputs.values())

        metrics = analyze_results(raw_list, dataset_list)
        assert metrics["total"] == 64
        assert metrics["passed"] == 48
        assert round(metrics["accuracy"], 1) == 75.0
        assert round(metrics["trust_score"], 1) == 96.6
        assert len(metrics["failures"]) == 16
        assert metrics["critical_fps"]["Wrong Contact Merge"] == 15
        assert metrics["critical_fps"]["Hallucinated Deal"] == 2
        assert metrics["critical_fps"]["Hallucinated Risk"] == 1
