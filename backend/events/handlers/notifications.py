import logging
from backend.events.base import EventHandler, EventPayload

logger = logging.getLogger("rerir.events.notifications")

class NotificationHandler(EventHandler):
    """Sends Slack, Email, or Web Push notifications based on events."""
    
    async def handle(self, event: EventPayload) -> None:
        # Placeholder for external integrations (e.g. VIP email alerts)
        logger.info(f"Notification triggered for {event.event_type.value} [{event.event_id}]")
