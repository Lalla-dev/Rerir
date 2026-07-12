// Rerir Meet Capture Background Service Worker
// Handles all backend communication to bypass Content Security Policies (CSP)

const API_BASE_URL = "http://localhost:8000"; // TODO: Update to production URL before distribution
const SYNC_QUEUE_KEY = "rerir_sync_queue";

// Helper to check backend health
async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE_URL}/health`);
    return res.ok;
  } catch (err) {
    return false;
  }
}

// Queue failed syncs
async function queueSync(contact, transcript) {
  const data = await chrome.storage.local.get(SYNC_QUEUE_KEY);
  const queue = data[SYNC_QUEUE_KEY] || [];
  queue.push({
    id: Date.now().toString(),
    contact,
    transcript,
    timestamp: new Date().toISOString()
  });
  await chrome.storage.local.set({ [SYNC_QUEUE_KEY]: queue });
  console.log(`Rerir Meet Extension: Queued sync for ${contact}. Total in queue: ${queue.length}`);
}

// Flush queue when backend is up
async function flushQueue() {
  const isHealthy = await checkBackendHealth();
  if (!isHealthy) return;

  const data = await chrome.storage.local.get(SYNC_QUEUE_KEY);
  const queue = data[SYNC_QUEUE_KEY] || [];
  
  if (queue.length === 0) return;

  console.log(`Rerir Meet Extension: Backend is healthy. Flushing ${queue.length} items from queue.`);
  
  const remainingQueue = [];
  
  for (const item of queue) {
    try {
      const res = await fetch(`${API_BASE_URL}/api/v2/ingest/meet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: item.contact,
          notes: item.transcript
        })
      });
      
      if (!res.ok) {
        remainingQueue.push(item);
      }
    } catch (err) {
      console.error("Flush error:", err);
      remainingQueue.push(item);
    }
  }

  await chrome.storage.local.set({ [SYNC_QUEUE_KEY]: remainingQueue });
}

// Periodically check health and flush queue every 15 seconds
setInterval(flushQueue, 15000);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "checkHealth") {
    checkBackendHealth().then(isHealthy => sendResponse({ isHealthy }));
    return true;
  }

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
      .catch(async err => {
        console.error("Rerir Meet Extension Background: Sync Error:", err);
        // Automatically queue the failed request
        await queueSync(message.contact, message.transcript);
        sendResponse({ success: false, queued: true, error: err.message });
      });
    return true; // Indicates asynchronous response
  }
});
