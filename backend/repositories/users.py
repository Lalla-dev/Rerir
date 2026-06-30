from supabase import Client
from .base import BaseRepository

class UserRepository(BaseRepository):
    def __init__(self, client: Client):
        super().__init__(client, "users")

    # Add specific methods here, e.g., get_by_email
    def get_by_email(self, email: str):
        response = self.client.table(self.table_name).select("*").eq("email", email).execute()
        data = response.data
        return data[0] if data else None
