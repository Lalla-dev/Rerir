from typing import TypeVar, Generic, Dict, Any, List, Optional
from supabase import Client

T = TypeVar('T')

class BaseRepository(Generic[T]):
    """
    Generic Base Repository for Supabase PostgREST operations.
    Provides standard CRUD methods.
    """
    def __init__(self, client: Client, table_name: str, has_soft_delete: bool = True):
        self.client = client
        self.table_name = table_name
        self.has_soft_delete = has_soft_delete

    @property
    def auth_tenant_id(self) -> Optional[str]:
        tenant_id = getattr(self.client, "auth_tenant_id", None)
        if isinstance(tenant_id, str) and tenant_id.strip():
            return tenant_id.strip()
        return None

    def get_by_id(self, record_id: str) -> Optional[Dict[str, Any]]:
        query = self.client.table(self.table_name).select("*").eq("id", record_id)
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        if self.has_soft_delete:
            query = query.is_("deleted_at", "null")
        response = query.execute()
        data = response.data
        return data[0] if data else None

    def list_all(
        self, 
        limit: int = 100, 
        offset: int = 0, 
        sort_by: str = "created_at", 
        sort_desc: bool = True,
        search_field: Optional[str] = None,
        search_query: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        query = self.client.table(self.table_name).select("*")
        
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
            
        if self.has_soft_delete:
            query = query.is_("deleted_at", "null")
            
        if search_field and search_query:
            query = query.ilike(search_field, f"%{search_query}%")
            
        query = query.order(sort_by, desc=sort_desc).range(offset, offset + limit - 1)
        response = query.execute()
        return response.data

    def create(self, data: Dict[str, Any]) -> Dict[str, Any]:
        record = dict(data)
        if self.auth_tenant_id and "tenant_id" not in record:
            record["tenant_id"] = self.auth_tenant_id
        response = self.client.table(self.table_name).insert(record).execute()
        return response.data[0] if response.data else {}

    def update(self, record_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        query = self.client.table(self.table_name).update(data).eq("id", record_id)
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return response.data[0] if response.data else {}

    def delete(self, record_id: str) -> bool:
        query = self.client.table(self.table_name).delete().eq("id", record_id)
        if self.auth_tenant_id:
            query = query.eq("tenant_id", self.auth_tenant_id)
        response = query.execute()
        return len(response.data) > 0
