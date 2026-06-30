// Rerir Meet Capture Background Service Worker
// Handles all backend communication to bypass Content Security Policies (CSP)

const API_BASE_URL = "http://localhost:8000"; // TODO: Update to production URL (e.g. https://api.rerir.com) before distribution

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "getContacts") {
    fetch(`${API_BASE_URL}/contacts`)
      .then(res => {
        if (!res.ok) throw new Error("API returned status " + res.status);
        return res.json();
      })
      .then(data => sendResponse({ success: true, data }))
      .catch(err => {
        console.error("Rerir Meet Extension Background: Failed to fetch contacts.", err);
        sendResponse({ success: false, error: err.message });
      });
    return true; // Indicates asynchronous response
  }

  if (message.action === "syncMeeting") {
    fetch(`${API_BASE_URL}/api/v2/ingest/meet`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contact: message.contact,
        notes: message.transcript
      })
    })
      .then(res => {
        if (!res.ok) throw new Error("Network response was not ok");
        return res.json();
      })
      .then(data => sendResponse({ success: true, data }))
      .catch(err => {
        console.error("Rerir Meet Extension Background: Sync Error:", err);
        sendResponse({ success: false, error: err.message });
      });
    return true; // Indicates asynchronous response
  }
});
