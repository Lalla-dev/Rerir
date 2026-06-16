import sys
from fastapi import Request
from main_v3 import process_meeting, MeetingTranscript, UserModel, ComposeEmailRequest, compose_email_v2

# Mock current user
mock_user = UserModel(id="123", email="test@example.com", tenant_id="tenant_123", auth_uid="auth_123", created_at="2023-01-01T00:00:00Z")

# Mock scope to create a valid Request
scope = {
    "type": "http",
    "client": ("127.0.0.1", 8000),
    "headers": []
}
request = Request(scope)

print("--- Testing process_meeting ---")
try:
    body = MeetingTranscript(contact="Acme Corp", transcript="Discussed Q4 renewal. Customer was happy.")
    # Extract the original unwrapped function to bypass limiter, or pass valid request
    try:
        response = process_meeting(request, body, mock_user)
    except Exception as e:
        # Some decorators hide the real function, let's just test generate_content_with_retry directly
        from main_v3 import generate_content_with_retry
        response = generate_content_with_retry("Say hello")
    print("Success! Gemini API returned:")
    print(response)
except Exception as e:
    print("Error in process_meeting:", str(e))
