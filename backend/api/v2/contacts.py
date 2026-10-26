import logging
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from typing import List, Optional

from backend.api.deps import get_db
from backend.repositories.contacts import ContactRepository
from backend.api.v2.schemas import ContactCreate, ContactUpdate, ContactResponse

logger = logging.getLogger("rerir.api.v2.contacts")

router = APIRouter(tags=["Contacts V2"])

ALLOWED_SORT_FIELDS = {"created_at", "canonical_name", "email", "updated_at", "last_interaction_at"}

@router.get("/", response_model=List[ContactResponse])
@router.get("", response_model=List[ContactResponse], include_in_schema=False)
def list_contacts(
    db: Client = Depends(get_db),
    limit: int = 100,
    offset: int = 0,
    sort_by: str = "created_at",
    sort_desc: bool = True,
    search: Optional[str] = None
):
    if limit < 1 or limit > 500:
        limit = min(max(limit, 1), 500)
    if sort_by not in ALLOWED_SORT_FIELDS:
        sort_by = "created_at"

    try:
        repo = ContactRepository(db)
        contacts = repo.list_all(
            limit=limit, 
            offset=offset, 
            sort_by=sort_by, 
            sort_desc=sort_desc, 
            search_field="canonical_name", 
            search_query=search
        )
        return contacts
    except Exception as e:
        logger.error("Failed to list contacts", exc_info=True)
        raise HTTPException(status_code=503, detail="Could not retrieve contacts. Please try again.")

@router.post("/", response_model=ContactResponse, status_code=status.HTTP_201_CREATED)
@router.post("", response_model=ContactResponse, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_contact(contact: ContactCreate, db: Client = Depends(get_db)):
    try:
        # Resolve tenant_id from the authenticated user
        tenant_id = getattr(db, "auth_tenant_id", None)
        if not isinstance(tenant_id, str):
            tenant_id = None
        if not tenant_id:
            user_res = db.table("users").select("tenant_id").execute()
            if not user_res.data:
                raise HTTPException(status_code=403, detail="User not found or not mapped to a tenant.")
            tenant_id = user_res.data[0]["tenant_id"]

        data = contact.model_dump(exclude_unset=True)
        data["tenant_id"] = tenant_id

        repo = ContactRepository(db)
        created = repo.create(data)
        logger.info("Contact created: %s (tenant: %s)", created.get("id"), tenant_id)
        return created
    except HTTPException:
        raise
    except Exception as e:
        error_msg = str(e).lower()
        # Catch Postgres unique constraint violations surfaced by PostgREST
        if "unique_contact_per_tenant" in error_msg or "duplicate key" in error_msg and "canonical_name" in error_msg:
            raise HTTPException(status_code=409, detail="A contact with this name already exists in your workspace.")
        if "unique_email_per_tenant" in error_msg or "duplicate key" in error_msg and "email" in error_msg:
            raise HTTPException(status_code=409, detail="A contact with this email already exists.")
        logger.error("Failed to create contact", exc_info=True)
        raise HTTPException(status_code=503, detail="Could not create contact. Please try again.")

@router.get("/{contact_id}", response_model=ContactResponse)
def get_contact(contact_id: str, db: Client = Depends(get_db)):
    try:
        repo = ContactRepository(db)
        contact = repo.get_by_id(contact_id)
        if not contact:
            raise HTTPException(status_code=404, detail="Contact not found")
        return contact
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to get contact %s", contact_id, exc_info=True)
        raise HTTPException(status_code=503, detail="Could not retrieve contact.")

@router.put("/{contact_id}", response_model=ContactResponse)
def update_contact(contact_id: str, contact_update: ContactUpdate, db: Client = Depends(get_db)):
    try:
        repo = ContactRepository(db)
        existing = repo.get_by_id(contact_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Contact not found")
        
        update_data = contact_update.model_dump(exclude_unset=True)
        if not update_data:
            return existing
            
        updated = repo.update(contact_id, update_data)
        logger.info("Contact updated: %s", contact_id)
        return updated
    except HTTPException:
        raise
    except Exception as e:
        error_msg = str(e).lower()
        if "unique_contact_per_tenant" in error_msg or "unique_email_per_tenant" in error_msg:
            raise HTTPException(status_code=409, detail="A contact with this name or email already exists.")
        logger.error("Failed to update contact %s", contact_id, exc_info=True)
        raise HTTPException(status_code=503, detail="Could not update contact.")

@router.delete("/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contact(contact_id: str, db: Client = Depends(get_db)):
    try:
        repo = ContactRepository(db)
        success = repo.delete(contact_id)
        if not success:
            raise HTTPException(status_code=404, detail="Contact not found")
        logger.info("Contact deleted: %s", contact_id)
        return None
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to delete contact %s", contact_id, exc_info=True)
        raise HTTPException(status_code=503, detail="Could not delete contact.")
