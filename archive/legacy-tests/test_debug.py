from qdrant_client import QdrantClient
from qdrant_client.http.models import Filter, FieldCondition, MatchValue

qdrant = QdrantClient(url="http://localhost:6333")

res = qdrant.scroll(
    collection_name="contacts",
    scroll_filter=Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value="test_tenant"))]),
    limit=10000,
    offset=None
)
print("Records length:", len(res[0]))
print("Offset:", res[1])
