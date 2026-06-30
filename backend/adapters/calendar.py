from typing import Any, Dict
from backend.adapters.base import BaseAdapter
from backend.api.v2.schemas import CaptureRequest, CaptureInputType, CaptureSource

class CalendarAdapter(BaseAdapter):
    """
    Parses standard calendar event metadata.
    Expected payload: {"title": "...", "attendees": ["..."], "organizer": "...", "start": "...", "end": "...", "meeting_link": "..."}
    """
    
    def normalize(self, payload: Dict[str, Any]) -> CaptureRequest:
        title = payload.get("title", "No Title")
        organizer = payload.get("organizer", "Unknown")
        attendees = payload.get("attendees", [])
        start = payload.get("start", "Unknown time")
        end = payload.get("end", "Unknown time")
        meeting_link = payload.get("meeting_link", "No link provided")
        
        attendees_str = ", ".join(attendees) if isinstance(attendees, list) else str(attendees)
        
        content = f"Event: {title}\nOrganizer: {organizer}\nAttendees: {attendees_str}\nTime: {start} to {end}\nLink: {meeting_link}"
        
        return CaptureRequest(
            input_type=CaptureInputType.calendar_event,
            source=CaptureSource.api,
            content=content,
            metadata={"adapter": "calendar"}
        )
