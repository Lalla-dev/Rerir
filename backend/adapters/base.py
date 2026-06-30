from abc import ABC, abstractmethod
from typing import Any, Dict, Optional
import time
from fastapi import Request
from backend.api.v2.schemas import CaptureRequest

class BaseAdapter(ABC):
    """
    Base class for all ingest adapters.
    Adapters normalize payloads from external sources into a unified CaptureRequest schema.
    They do NOT contain business logic.
    """
    
    def __init__(self):
        # Observability Metrics
        self.total_events: int = 0
        self.failed_events: int = 0
        self.last_event_time: Optional[float] = None
        self.last_error: Optional[str] = None
        
        # Latency tracking
        self._total_latency_ms: float = 0.0

    async def authenticate(self, request: Request) -> bool:
        """
        Authenticate the incoming request. 
        Defaults to True as FastAPI's Depends often handles auth at the route level.
        """
        return True

    @abstractmethod
    def normalize(self, payload: Any) -> CaptureRequest:
        """Transforms external payload into normalized CaptureRequest"""
        pass
        
    def record_success(self, duration_ms: float) -> None:
        """Track successful event processing."""
        self.total_events += 1
        self.last_event_time = time.time()
        self._total_latency_ms += duration_ms

    def record_failure(self, error: Exception) -> None:
        """Track failed event processing."""
        self.failed_events += 1
        self.last_error = str(error)
        self.last_event_time = time.time()
        
    def get_average_latency_ms(self) -> float:
        if self.total_events == 0:
            return 0.0
        return round(self._total_latency_ms / self.total_events, 2)

    def health(self) -> Dict[str, Any]:
        """Expose observability metrics for the /diagnostics endpoint."""
        status = "healthy" if (self.failed_events == 0 or (self.total_events > 0 and (self.failed_events / (self.total_events + self.failed_events) < 0.1))) else "degraded"
        
        return {
            "adapter": self.__class__.__name__,
            "status": status,
            "total_events": self.total_events,
            "failed_events": self.failed_events,
            "last_event_time": self.last_event_time,
            "average_latency_ms": self.get_average_latency_ms(),
            "last_error": self.last_error
        }
