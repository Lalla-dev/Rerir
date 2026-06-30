from supabase import Client
from .base import BaseRepository

class CompanyRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "companies")

    def search_by_name(self, name: str):
        response = self.client.table(self.table_name).select("*").ilike("name", f"%{name}%").execute()
        return response.data
