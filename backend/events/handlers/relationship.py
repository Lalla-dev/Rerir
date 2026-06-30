import logging
from backend.events.base import EventHandler, EventPayload
# Wait, we need to import update_relationship_context from main.py
import main

logger = logging.getLogger("rerir.events.relationship")

class RelationshipScoreHandler(EventHandler):
    """Refreshes the relationship score when a new capture or interaction is recorded."""
    
    async def handle(self, event: EventPayload) -> None:
        logger.info(f"RelationshipScoreHandler processing {event.event_type.value}")
        # The data should contain contact_id or we extract it from the event
        contact_id = event.data.get("contact_id")
        if not contact_id:
            logger.warning("No contact_id in event data, skipping relationship score update.")
            return
            
        try:
            # Recompute the score
            main.update_relationship_context(contact_id, event.tenant_id)
            logger.info(f"Successfully refreshed relationship score for contact {contact_id}")
        except Exception as e:
            logger.error(f"Failed to refresh relationship score: {str(e)}")
