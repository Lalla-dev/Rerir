import logging
import asyncio
from typing import Dict, List, Type
from backend.events.base import EventPayload, EventHandler
from backend.events.event_types import DomainEvent

logger = logging.getLogger("rerir.events.dispatcher")

class EventDispatcher:
    def __init__(self):
        self._subscribers: Dict[DomainEvent, List[EventHandler]] = {
            event: [] for event in DomainEvent
        }
        
    def subscribe(self, event_type: DomainEvent, handler: EventHandler):
        if handler not in self._subscribers[event_type]:
            self._subscribers[event_type].append(handler)
            logger.info(f"Subscribed {handler.__class__.__name__} to {event_type.value}")
            
    def publish(self, event: EventPayload):
        logger.info(f"Publishing event {event.event_type.value} [{event.event_id}]")
        handlers = self._subscribers.get(event.event_type, [])
        for handler in handlers:
            try:
                # In MVP we execute synchronously or fire-and-forget in background
                # In production, this might publish to a Redis stream or Kafka topic
                asyncio.create_task(self._safe_handle(handler, event))
            except Exception as e:
                logger.error(f"Failed to dispatch {event.event_type.value} to {handler.__class__.__name__}: {str(e)}")

    async def _safe_handle(self, handler: EventHandler, event: EventPayload):
        try:
            # We assume handle can be synchronous (blocking) or asynchronous
            if asyncio.iscoroutinefunction(handler.handle):
                await handler.handle(event)
            else:
                # Run sync handlers in a threadpool to not block the event loop
                await asyncio.to_thread(handler.handle, event)
        except Exception as e:
            logger.exception(f"Error in event handler {handler.__class__.__name__}: {str(e)}")

# Global singleton dispatcher
dispatcher = EventDispatcher()
