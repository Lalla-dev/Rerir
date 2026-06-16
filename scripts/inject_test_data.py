from qdrant_client import QdrantClient
from qdrant_client.models import PointStruct, VectorParams, Distance
from datetime import datetime
import uuid

qdrant = QdrantClient(url="http://localhost:6333")

TENANT_ID = "test_tenant"

def inject():
    # Insert Contact
    contact_name = "Satya Nadella"
    qdrant.upsert(
        collection_name="contacts",
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=[0.0],
                payload={
                    "contact": contact_name,
                    "tenant_id": TENANT_ID,
                    "created_at": datetime.utcnow().isoformat()
                }
            )
        ]
    )

    # Insert Deal
    qdrant.upsert(
        collection_name="deals",
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=[0.0],
                payload={
                    "contact": contact_name,
                    "title": "Enterprise E5 Licensing Expansion",
                    "value": 150000,
                    "stage": "proposal",
                    "tenant_id": TENANT_ID,
                    "created_at": datetime.utcnow().isoformat()
                }
            )
        ]
    )

    # Insert Followup
    qdrant.upsert(
        collection_name="followups",
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=[0.0],
                payload={
                    "contact": contact_name,
                    "task": "Send finalized pricing model",
                    "due_date": datetime.utcnow().isoformat(),
                    "priority": "high",
                    "status": "open",
                    "tenant_id": TENANT_ID,
                    "created_at": datetime.utcnow().isoformat()
                }
            )
        ]
    )

    print("Injected contact, deal, and followup.")

if __name__ == "__main__":
    inject()
