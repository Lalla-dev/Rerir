from backend.adapters.webhook import GenericWebhookAdapter
from backend.adapters.meet import MeetAdapter
from backend.adapters.gmail import GmailAdapter
from backend.adapters.calendar import CalendarAdapter

# Singleton instances for observability tracking
webhook_adapter = GenericWebhookAdapter()
meet_adapter = MeetAdapter()
gmail_adapter = GmailAdapter()
calendar_adapter = CalendarAdapter()

adapters = {
    "webhook": webhook_adapter,
    "meet": meet_adapter,
    "gmail": gmail_adapter,
    "calendar": calendar_adapter
}
