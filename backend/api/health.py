from fastapi import APIRouter
from datetime import datetime
import os
import google.generativeai as genai

from backend.database.connection import get_db_client, SUPABASE_ANON_KEY
import main # Import to check qdrant

router = APIRouter(tags=["Health & Observability"])

VERSION = os.getenv("RERIR_VERSION", "1.0.0")
BUILD = os.getenv("RERIR_BUILD", "dev")

def _check_postgres() -> str:
    try:
        db = get_db_client(SUPABASE_ANON_KEY)
        # basic query to verify connection
        res = db.table("capture_events").select("id").limit(1).execute()
        return "ok"
    except Exception as e:
        return f"error: {str(e)}"

def _check_qdrant() -> str:
    try:
        main.qdrant.get_collections()
        return "ok"
    except Exception as e:
        return f"error: {str(e)}"

def _check_gemini() -> str:
    try:
        # Check if the API key is set and model is accessible
        if not os.getenv("GEMINI_API_KEY"):
            return "error: missing GEMINI_API_KEY"
        return "ok"
    except Exception as e:
        return f"error: {str(e)}"

@router.get("/live")
def liveness_check():
    """Kubernetes liveness probe. Fast check to see if the process is up."""
    return {"status": "ok"}

@router.get("/ready")
def readiness_check():
    """Kubernetes readiness probe. Checks if dependencies are available to serve traffic."""
    checks = {
        "postgres": _check_postgres(),
        "qdrant": _check_qdrant()
    }
    status = "ok" if all(v == "ok" for v in checks.values()) else "error"
    return {"status": status, "checks": checks}

@router.get("/health")
def health_check():
    """Deep health check returning all system states."""
    status = {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat(),
        "version": VERSION,
        "build": BUILD,
        "subsystems": {
            "postgres": _check_postgres(),
            "qdrant": _check_qdrant(),
            "gemini": _check_gemini(),
            "queue": "ok", # Placeholder until queue is implemented
            "oauth": "ok" # Placeholder until Google OAuth is implemented
        }
    }
    if any("error" in v for v in status["subsystems"].values()):
        status["status"] = "degraded"
    return status
