import json
from typing import Any, Dict
from backend.adapters.base import BaseAdapter
from backend.api.v2.schemas import CaptureRequest, CaptureInputType, CaptureSource

class GenericWebhookAdapter(BaseAdapter):
    """
    Accepts arbitrary JSON payloads.
    Normalizes by stringifying the JSON to `content`.
    """
    
    def normalize(self, payload: Any) -> CaptureRequest:
        # If payload is already a dict, stringify it cleanly
        if isinstance(payload, dict):
            # If the user wrapped their payload in a "body" or "content", we can extract it,
            # but for generic webhooks we just stringify the whole thing so no data is lost.
            content = json.dumps(payload, indent=2)
        else:
            content = str(payload)
            
        return CaptureRequest(
            input_type=CaptureInputType.api_webhook,
            source=CaptureSource.api,
            content=content,
            metadata={"adapter": "generic_webhook"}
        )
