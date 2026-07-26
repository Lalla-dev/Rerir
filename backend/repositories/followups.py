from supabase import Client
from .base import BaseRepository

class FollowupRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "followups")

    def list_by_contact(self, contact_id: str):
        response = self.client.table(self.table_name).select("*").eq("contact_id", contact_id).is_("deleted_at", "null").execute()
        return response.data

    def list_open_followups(self):
        response = self.client.table(self.table_name).select("*").eq("status", "open").is_("deleted_at", "null").execute()
        return response.data
