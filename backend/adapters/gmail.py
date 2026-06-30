from typing import Any, Dict
from backend.adapters.base import BaseAdapter
from backend.api.v2.schemas import CaptureRequest, CaptureInputType, CaptureSource

class GmailAdapter(BaseAdapter):
    """
    Parses standard email metadata.
    Expected payload: {"subject": "...", "sender": "...", "recipients": ["..."], "body": "...", "thread_id": "..."}
    """
    
    def normalize(self, payload: Dict[str, Any]) -> CaptureRequest:
        subject = payload.get("subject", "No Subject")
        sender = payload.get("sender", "Unknown")
        recipients = payload.get("recipients", [])
        body = payload.get("body", "")
        thread_id = payload.get("thread_id")
        
        # Format the content into a readable string for the Capture Engine
        recipients_str = ", ".join(recipients) if isinstance(recipients, list) else str(recipients)
        
        content = f"From: {sender}\nTo: {recipients_str}\nSubject: {subject}\n\n{body}"
        
        metadata = {"adapter": "gmail"}
        if thread_id:
            metadata["thread_id"] = thread_id
            
        return CaptureRequest(
            input_type=CaptureInputType.email,
            source=CaptureSource.api,
            content=content,
            metadata=metadata
        )
