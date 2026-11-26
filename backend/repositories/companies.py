from supabase import Client
from .base import BaseRepository

class CompanyRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "companies", has_soft_delete=False)

    def search_by_name(self, name: str):
        query = self.client.table(self.table_name).select("*").ilike("name", f"%{name}%")
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return response.data
