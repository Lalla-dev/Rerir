from qdrant_client import QdrantClient
from qdrant_client.http.models import Filter, FieldCondition, MatchValue

qdrant = QdrantClient(url="http://localhost:6333")

offset = None
count = 0
while True:
    res = qdrant.scroll(
        collection_name="contacts",
        scroll_filter=Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value="test_tenant"))]),
        limit=100,
        offset=offset
    )
    count += 1
    print(f"Page {count}: got {len(res[0])} records, next_offset={res[1]}")
    if res[1] is None or count > 5:
        break
    offset = res[1]
