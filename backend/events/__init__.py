from backend.events.dispatcher import dispatcher
from backend.events.event_types import DomainEvent
from backend.events.handlers.relationship import RelationshipScoreHandler
from backend.events.handlers.analytics import AnalyticsHandler
from backend.events.handlers.notifications import NotificationHandler

def setup_event_bus():
    """Register all domain event handlers."""
    
    rel_handler = RelationshipScoreHandler()
    analytics_handler = AnalyticsHandler()
    notif_handler = NotificationHandler()
    
    # Register Relationship Score updates
    dispatcher.subscribe(DomainEvent.CAPTURE_COMMITTED, rel_handler)
    dispatcher.subscribe(DomainEvent.INTERACTION_CREATED, rel_handler)
    
    # Register Analytics tracking
    for event_type in DomainEvent:
        dispatcher.subscribe(event_type, analytics_handler)
        
    # Register Notifications
    dispatcher.subscribe(DomainEvent.CAPTURE_COMMITTED, notif_handler)
    dispatcher.subscribe(DomainEvent.DEAL_UPDATED, notif_handler)
    dispatcher.subscribe(DomainEvent.RELATIONSHIP_UPDATED, notif_handler)
