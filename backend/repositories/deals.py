from supabase import Client
from .base import BaseRepository

class DealRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "deals")

    def list_by_contact(self, contact_id: str):
        query = self.client.table(self.table_name).select("*").eq("contact_id", contact_id).is_("deleted_at", "null")
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return response.data

    def list_by_stage(self, stage: str):
        query = self.client.table(self.table_name).select("*").eq("stage", stage).is_("deleted_at", "null")
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return response.data
