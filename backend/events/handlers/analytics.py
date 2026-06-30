import logging
from backend.events.base import EventHandler, EventPayload

logger = logging.getLogger("rerir.events.analytics")

class AnalyticsHandler(EventHandler):
    """Tracks metrics and updates dashboards based on events."""
    
    async def handle(self, event: EventPayload) -> None:
        # In MVP, just log it. In future, write to time-series DB or PostHog
        logger.info(f"Analytics metric recorded: {event.event_type.value} for tenant {event.tenant_id}")
