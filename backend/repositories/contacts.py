from supabase import Client
from .base import BaseRepository

class ContactRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "contacts")

    def get_by_email(self, email: str):
        query = self.client.table(self.table_name).select("*").eq("email", email).is_("deleted_at", "null")
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        data = response.data
        return data[0] if data else None
        
    def list_by_company(self, company_id: str):
        query = self.client.table(self.table_name).select("*").eq("company_id", company_id).is_("deleted_at", "null")
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return response.data
