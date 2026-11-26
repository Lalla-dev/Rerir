from supabase import Client
from .base import BaseRepository

class UserRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "users", has_soft_delete=False)

    def get_by_email(self, email: str):
        query = self.client.table(self.table_name).select("*").eq("email", email)
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        data = response.data
        return data[0] if data else None
