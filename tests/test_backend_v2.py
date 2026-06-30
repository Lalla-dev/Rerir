# test_backend_v2.py
import uuid
import sys
from unittest.mock import patch, MagicMock

# because main connects to Qdrant and loads the embedding model at module level.
_mock_qdrant_instance = MagicMock()
_mock_qdrant_instance.get_collections.return_value = MagicMock(collections=[])

_mock_qdrant_class = MagicMock(return_value=_mock_qdrant_instance)
_mock_model_instance = MagicMock()
_mock_model_instance.encode.return_value = [0.0] * 384
_mock_model_class = MagicMock(return_value=_mock_model_instance)

_mock_google_genai = MagicMock()
_mock_google_genai.GenerativeModel.return_value = MagicMock()

with patch.dict(sys.modules, {
    "qdrant_client": MagicMock(
        QdrantClient=_mock_qdrant_class,
        models=MagicMock(
            VectorParams=MagicMock(),
            Distance=MagicMock(COSINE="Cosine"),
            PointStruct=MagicMock(),
            PointIdsList=MagicMock(),
        )
    ),
    "qdrant_client.models": MagicMock(
        VectorParams=MagicMock(),
        Distance=MagicMock(COSINE="Cosine"),
        PointStruct=MagicMock(),
        PointIdsList=MagicMock(),
    ),
    "sentence_transformers": MagicMock(SentenceTransformer=_mock_model_class),
    "google.generativeai": _mock_google_genai,
    "google": MagicMock(generativeai=_mock_google_genai),
    "dotenv": MagicMock(load_dotenv=MagicMock()),
}):
    sys.path.insert(0, r"c:\Users\Shubham\Desktop\ai-workspace")
    import main
    from main import pipeline, app, VALID_STAGES

from hypothesis import given, settings
from hypothesis import strategies as st


VALID_STAGE_LIST = sorted(VALID_STAGES)


def deal_strategy():
    """
    Strategy generating mock Qdrant-like point objects with:
      - id as a UUID string (st.uuids().map(str))
      - payload with contact (text), title (text), value (floats),
        stage sampled from the 7 valid stages
    """
    def make_point(d):
        point = MagicMock()
        point.id = d["id"]
        point.payload = {
            "contact": d["contact"],
            "title": d["title"],
            "value": d["value"],
            "stage": d["stage"],
        }
        return point

    return st.fixed_dictionaries({
        "id": st.uuids().map(str),
        "contact": st.text(min_size=1, max_size=30),
        "title": st.text(min_size=1, max_size=30),
        "value": st.floats(min_value=0.0, max_value=1_000_000.0, allow_nan=False, allow_infinity=False),
        "stage": st.sampled_from(VALID_STAGE_LIST),
    }).map(make_point)


# Feature: backend-v2, Property 10: Pipeline Grouping Completeness
@given(deals=st.lists(deal_strategy(), min_size=0, max_size=30))
@settings(max_examples=100)
def test_pipeline_grouping(deals):
    """
    For any list of deals in the deals collection (including empty),
    GET /pipeline SHALL return a JSON object containing exactly the seven
    keys lead, qualified, demo, proposal, negotiation, won, lost — each
    mapped to an array containing only deals whose stage matches that key,
    with each deal including an id field.

    Validates: Requirements 5.3, 5.4
    """
    # Patch the qdrant attribute directly on the already-imported module object.
    original_qdrant = main.qdrant
    mock_qdrant = MagicMock()
    mock_qdrant.scroll.return_value = (deals, None)
    main.qdrant = mock_qdrant
    try:
        result = pipeline(main.UserModel(id="test", auth_uid="test", tenant_id="test", email="test@test.com", aud="authenticated", created_at="now"))
    finally:
        main.qdrant = original_qdrant

    # 1. All 7 stage keys must be present
    assert set(result.keys()) == VALID_STAGES, (
        f"Expected exactly {VALID_STAGES}, got {set(result.keys())}"
    )

    # 2. No extra keys beyond the 7 valid stages
    assert set(result.keys()) <= VALID_STAGES, (
        f"Unexpected keys: {set(result.keys()) - VALID_STAGES}"
    )

    # 3. Each deal appears in the correct stage bucket with an id field
    #    equal to str(point.id)
    for point in deals:
        stage = point.payload["stage"].lower()
        bucket = result[stage]
        matching = [d for d in bucket if d.get("id") == str(point.id)]
        assert len(matching) == 1, (
            f"Deal {point.id} not found exactly once in bucket '{stage}'; "
            f"bucket ids: {[d.get('id') for d in bucket]}"
        )
        assert "id" in matching[0], f"id field missing from deal in bucket '{stage}'"
        assert matching[0]["id"] == str(point.id), (
            f"id mismatch: expected {str(point.id)}, got {matching[0]['id']}"
        )

    # 4. Each bucket contains only deals whose stage matches that bucket's key
    for stage_key in VALID_STAGES:
        for item in result[stage_key]:
            assert item.get("stage", "").lower() == stage_key, (
                f"Deal in bucket '{stage_key}' has stage '{item.get('stage')}'"
            )


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
