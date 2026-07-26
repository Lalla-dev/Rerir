from supabase import Client
from .base import BaseRepository

class ContactRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "contacts")

    def get_by_email(self, email: str):
        response = self.client.table(self.table_name).select("*").eq("email", email).is_("deleted_at", "null").execute()
        data = response.data
        return data[0] if data else None
        
    def list_by_company(self, company_id: str):
        response = self.client.table(self.table_name).select("*").eq("company_id", company_id).is_("deleted_at", "null").execute()
        return response.data
