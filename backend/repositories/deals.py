from supabase import Client
from .base import BaseRepository

class DealRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "deals")

    def list_by_contact(self, contact_id: str):
        response = self.client.table(self.table_name).select("*").eq("contact_id", contact_id).is_("deleted_at", "null").execute()
        return response.data

    def list_by_stage(self, stage: str):
        response = self.client.table(self.table_name).select("*").eq("stage", stage).is_("deleted_at", "null").execute()
        return response.data
