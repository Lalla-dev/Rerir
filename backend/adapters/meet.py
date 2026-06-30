from typing import Any, Dict
from backend.adapters.base import BaseAdapter
from backend.api.v2.schemas import CaptureRequest, CaptureInputType, CaptureSource

class MeetAdapter(BaseAdapter):
    """
    Parses Google Meet Extension payloads.
    Expected payload: {"contact": "...", "notes": "..."}
    """
    
    def normalize(self, payload: Dict[str, Any]) -> CaptureRequest:
        contact = payload.get("contact")
        notes = payload.get("notes", "")
        
        return CaptureRequest(
            input_type=CaptureInputType.meeting_transcript,
            source=CaptureSource.meet_extension,
            content=notes,
            hint_contact=contact,
            metadata={"adapter": "google_meet"}
        )
