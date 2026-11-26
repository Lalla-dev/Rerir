import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from supabase import Client

from backend.api.deps import get_current_user_from_db, get_db

logger = logging.getLogger("rerir.api.v2.profile")

router = APIRouter(tags=["Profile"])
compat_router = APIRouter(tags=["Profile"])


class ProfileResponse(BaseModel):
    user_id: str
    tenant_id: str
    email: Optional[str] = None
    display_name: Optional[str] = None
    role: Optional[str] = None
    is_admin: bool = False
    has_completed_onboarding: bool = False


class ProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = None
    has_completed_onboarding: Optional[bool] = None


@router.get("/", response_model=ProfileResponse)
@router.get("", response_model=ProfileResponse, include_in_schema=False)
def get_profile(current_user: dict = Depends(get_current_user_from_db)):
    """Returns the verified profile for the authenticated user."""
    return ProfileResponse(**current_user)


@compat_router.get("/profile", response_model=ProfileResponse, include_in_schema=False)
def get_profile_compat(current_user: dict = Depends(get_current_user_from_db)):
    """Compatibility route for frontend clients calling GET /profile."""
    return ProfileResponse(**current_user)


@router.post("/onboarding-complete")
def complete_onboarding(
    current_user: dict = Depends(get_current_user_from_db),
    db: Client = Depends(get_db),
):
    """Marks onboarding as completed for the authenticated user within their own tenant."""
    try:
        (
            db.table("users")
            .update({"has_completed_onboarding": True})
            .eq("id", current_user["user_id"])
            .eq("tenant_id", current_user["tenant_id"])
            .execute()
        )
        return {"status": "ok", "has_completed_onboarding": True}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to update onboarding status: %s", exc)
        raise HTTPException(
            status_code=503, detail="Unable to update onboarding status"
        ) from exc


@router.patch("/", response_model=ProfileResponse)
@router.patch("", response_model=ProfileResponse, include_in_schema=False)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: dict = Depends(get_current_user_from_db),
    db: Client = Depends(get_db),
):
    """Updates allowed non-privileged profile fields (display_name, has_completed_onboarding)."""
    updates = {}
    if payload.display_name is not None:
        cleaned = payload.display_name.strip()[:120]
        updates["display_name"] = cleaned
    if payload.has_completed_onboarding is not None:
        updates["has_completed_onboarding"] = bool(payload.has_completed_onboarding)

    if not updates:
        return ProfileResponse(**current_user)

    try:
        (
            db.table("users")
            .update(updates)
            .eq("id", current_user["user_id"])
            .eq("tenant_id", current_user["tenant_id"])
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to update user profile: %s", exc)
        raise HTTPException(status_code=503, detail="Unable to update profile") from exc

    merged = {**current_user, **updates}
    return ProfileResponse(**merged)
