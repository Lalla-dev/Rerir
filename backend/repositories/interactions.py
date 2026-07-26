from supabase import Client
from .base import BaseRepository

class InteractionRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "interactions")

    def list_by_contact(self, contact_id: str):
        response = self.client.table(self.table_name).select("*").eq("contact_id", contact_id).is_("deleted_at", "null").order("created_at", desc=True).execute()
        return response.data

    def list_by_type(self, interaction_type: str):
        response = self.client.table(self.table_name).select("*").eq("type", interaction_type).is_("deleted_at", "null").execute()
        return response.data
