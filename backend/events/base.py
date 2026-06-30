from abc import ABC, abstractmethod
from typing import Any, Dict
from pydantic import BaseModel, Field
import time
import uuid
from backend.events.event_types import DomainEvent

class EventPayload(BaseModel):
    """Standardized event payload wrapper for domain events."""
    event_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: float = Field(default_factory=time.time)
    event_type: DomainEvent
    tenant_id: str
    user_id: str
    data: Dict[str, Any]

class EventHandler(ABC):
    """Base class for all event subscribers."""
    
    @abstractmethod
    def handle(self, event: EventPayload) -> None:
        """Process the domain event synchronously or enqueue for async."""
        pass
