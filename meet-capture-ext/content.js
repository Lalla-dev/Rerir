// Rerir Meet Capture Engine
// Injects a floating UI into Google Meet and passively records closed captions.
console.log("Rerir Meet Capture: content.js loaded successfully");

let capturedTranscript = [];
let capturedSet = new Set();
let isListening = true;

// Restore from local storage on load
chrome.storage.local.get(["draftTranscript"], (data) => {
  if (data.draftTranscript && data.draftTranscript.length > 0) {
    capturedTranscript = data.draftTranscript;
    capturedTranscript.forEach(t => capturedSet.add(t));
    console.log(`Rerir Meet Capture: Restored ${capturedTranscript.length} lines from local buffer.`);
    updateStatus();
    // The ccWarning element might not be created yet, so we'll check it in updateStatus or observer.
  }
});


// ─── DOM Observation (Capture Engine) ───────────────────────────────────────────
const observer = new MutationObserver(() => {
  if (!isListening) return;
  // Google Meet captions typically use classes like .iTtpOb or .CNusnd
  const elements = document.querySelectorAll('div[class*="iTtpOb"], div[class*="CNusnd"]');
  
  elements.forEach((el) => {
    const text = (el.innerText || el.textContent || "").trim();
    if (text && !capturedSet.has(text)) {
      capturedSet.add(text);
      capturedTranscript.push(text);
      
      // Buffer locally to prevent data loss
      chrome.storage.local.set({ draftTranscript: capturedTranscript });
      
      // Hide warning once captions start flowing
      if (typeof ccWarning !== 'undefined' && ccWarning.style.display !== "none") {
        ccWarning.style.display = "none";
      }
      
      updateStatus();
    }
  });
});

function startListening() {
  isListening = true;
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

function stopListening() {
  isListening = false;
  observer.disconnect();
}

startListening();

// ─── Floating UI ─────────────────────────────────────────────────────────────
const uiContainer = document.createElement("div");
uiContainer.style.cssText = `
  position: fixed;
  bottom: 100px;
  right: 24px;
  width: 320px;
  background-color: #09090b; /* zinc-950 */
  border: 1px solid #27272a; /* zinc-800 */
  border-radius: 12px;
  padding: 16px;
  color: #fafafa; /* zinc-50 */
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -4px rgba(0, 0, 0, 0.5);
  z-index: 2147483647; /* Maximum possible z-index */
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

// Header & Status Indicator
const header = document.createElement("div");
header.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
header.innerHTML = `
  <div style="display: flex; align-items: center; gap: 8px;">
    <button id="rerir-min-btn" style="background: none; border: none; color: #a1a1aa; cursor: pointer; font-family: monospace; font-size: 16px; padding: 0; line-height: 1;">[-]</button>
    <div style="font-weight: 600; font-size: 14px; letter-spacing: -0.01em;">Rerir Capture</div>
  </div>
  <div style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: #a1a1aa;">
    <div id="rerir-indicator" style="width: 8px; height: 8px; border-radius: 50%; background-color: #22c55e; animation: rerir-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;"></div>
    <span id="rerir-status">Listening...</span>
  </div>
`;

// Health Polling
setInterval(() => {
  chrome.runtime.sendMessage({ action: "checkHealth" }, (response) => {
    const statusEl = document.getElementById("rerir-status");
    const indicatorEl = document.getElementById("rerir-indicator");
    if (chrome.runtime.lastError || !response || !response.isHealthy) {
      if (statusEl) statusEl.textContent = "API Offline";
      if (indicatorEl) indicatorEl.style.backgroundColor = "#ef4444"; // red-500
    } else {
      if (statusEl) statusEl.textContent = isListening ? "Listening..." : "Paused";
      if (indicatorEl) indicatorEl.style.backgroundColor = isListening ? "#22c55e" : "#f59e0b"; // green or amber
    }
  });
}, 5000);

// CSS is now loaded via content.css in manifest.json

// Contact Selection Dropdown & Retry
const contactWrapper = document.createElement("div");
contactWrapper.style.cssText = "display: flex; gap: 8px;";

const contactSelect = document.createElement("select");
contactSelect.id = "rerir-contact-select";
contactSelect.style.cssText = `
  flex: 1;
  padding: 8px 12px;
  background-color: #18181b; /* zinc-900 */
  border: 1px solid #27272a; /* zinc-800 */
  border-radius: 6px;
  color: #fafafa;
  font-size: 13px;
  cursor: pointer;
  appearance: none;
`;
contactSelect.innerHTML = `<option value="">Select Contact...</option>`;

const retryBtn = document.createElement("button");
retryBtn.style.cssText = `
  padding: 8px 12px;
  background-color: #27272a;
  border: 1px solid #3f3f46;
  border-radius: 6px;
  color: #fafafa;
  font-size: 13px;
  cursor: pointer;
  display: none;
`;
retryBtn.textContent = "Retry";

contactWrapper.appendChild(contactSelect);
contactWrapper.appendChild(retryBtn);

function loadContacts() {
  contactSelect.innerHTML = `<option value="">Loading...</option>`;
  retryBtn.style.display = "none";
  
  chrome.runtime.sendMessage({ action: "getContacts" }, (response) => {
    if (response && response.success) {
      const contacts = Array.isArray(response.data) ? response.data : response.data.contacts || [];
      if (contacts.length === 0) {
        contactSelect.innerHTML = `<option value="">Auto-detect Contact</option>`;
      } else {
        contactSelect.innerHTML = `<option value="">Auto-detect Contact</option>`;
        contacts.forEach(c => {
          const option = document.createElement("option");
          option.value = c;
          option.textContent = c;
          contactSelect.appendChild(option);
        });
      }
    } else {
      console.error("Rerir Meet Extension: Failed to fetch contacts.", response?.error);
      contactSelect.innerHTML = `<option value="">DB Offline (Cannot Load Contacts)</option>`;
      retryBtn.style.display = "block";
    }
  });
}

retryBtn.addEventListener("click", loadContacts);
loadContacts();

// Action Row
const actionRow = document.createElement("div");
actionRow.style.cssText = "display: flex; gap: 8px; width: 100%;";

// Sync Button
const syncBtn = document.createElement("button");
syncBtn.id = "rerir-sync-btn";
syncBtn.style.cssText = `
  flex: 1;
  padding: 10px;
  background-color: #18181b; /* zinc-900 */
  border: 1px solid #27272a;
  color: #fafafa;
  font-weight: 500;
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.15s;
`;
syncBtn.textContent = "Stop Capture & Sync (0 lines)";

// Pause Button
const pauseBtn = document.createElement("button");
pauseBtn.id = "rerir-pause-btn";
pauseBtn.style.cssText = `
  padding: 10px;
  background-color: transparent;
  border: 1px solid #52525b;
  border-radius: 6px;
  color: #a1a1aa;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s;
`;
pauseBtn.textContent = "Pause";

actionRow.appendChild(syncBtn);
actionRow.appendChild(pauseBtn);

// Build UI structure (only once)
const bodyWrapper = document.createElement("div");
bodyWrapper.style.cssText = "display: flex; flex-direction: column; gap: 12px; transition: height 0.3s ease;";

// Captions Warning Banner
const ccWarning = document.createElement("div");
ccWarning.style.cssText = `
  background-color: #3f3f46;
  color: #f4f4f5;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  text-align: center;
  font-weight: 500;
`;
ccWarning.textContent = "⚠️ Please turn on Captions (CC) in Meet";

bodyWrapper.appendChild(ccWarning);
bodyWrapper.appendChild(contactWrapper);
bodyWrapper.appendChild(actionRow);

uiContainer.appendChild(header);
uiContainer.appendChild(bodyWrapper);

// Minimize Toggle
const minBtn = header.querySelector("#rerir-min-btn");
if (minBtn) {
  minBtn.addEventListener("click", () => {
    if (bodyWrapper.style.display === "none") {
      bodyWrapper.style.display = "flex";
      minBtn.textContent = "[-]";
    } else {
      bodyWrapper.style.display = "none";
      minBtn.textContent = "[+]";
    }
  });
}

function injectUI() {
  // Only inject if we are actually in a meeting room (URL has a path like /abc-defg-hij)
  if (window.location.pathname.length < 5) return;
  if (document.body.contains(uiContainer)) return;

  console.log("Rerir Meet Capture: Injecting UI into document.body");
  document.body.appendChild(uiContainer);

  // Entrance Animation
  uiContainer.animate([
    { opacity: 0, transform: 'translateY(12px)' },
    { opacity: 1, transform: 'translateY(0)' }
  ], {
    duration: 400,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    fill: 'forwards'
  });
}

// Google Meet is an SPA. It changes URLs without reloading the page.
// We must periodically check and re-inject if the meeting room loads.
setInterval(injectUI, 1500);

function updateStatus() {
  syncBtn.textContent = `Stop Capture & Sync (${capturedTranscript.length} lines)`;
  if (capturedTranscript.length > 0 && typeof ccWarning !== 'undefined') {
    ccWarning.style.display = "none";
  }
}

// ─── Backend Handoff ──────────────────────────────────────────────────────────
syncBtn.addEventListener("click", async () => {
  const selectedContact = contactSelect.value;
  
  if (capturedTranscript.length === 0) {
    alert("No transcript captured yet. Turn on captions in Meet.");
    return;
  }

  const originalText = syncBtn.textContent;
  syncBtn.textContent = "Syncing...";
  syncBtn.disabled = true;

  chrome.runtime.sendMessage({
    action: "syncMeeting",
    contact: selectedContact,
    transcript: capturedTranscript.join("\n")
  }, (response) => {
    if (response && response.success) {
      // Clear buffer on success
      chrome.storage.local.remove(["draftTranscript"]);
      
      syncBtn.textContent = "Synced Successfully!";
      syncBtn.style.backgroundColor = "#064e3b"; // emerald-900
      syncBtn.style.borderColor = "#047857"; // emerald-600
      
      // Collapse UI smoothly after 2 seconds
      setTimeout(() => {
        const exitAnim = uiContainer.animate([
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(8px)' }
        ], { duration: 300, easing: 'ease-in', fill: 'forwards' });
        
        exitAnim.onfinish = () => {
          uiContainer.remove();
          isListening = false;
        };
      }, 2000);
    } else if (response && response.queued) {
      // Safely queued in background, clear local buffer
      chrome.storage.local.remove(["draftTranscript"]);
      
      syncBtn.textContent = "Queued for Sync (API Offline)";
      syncBtn.style.backgroundColor = "#b45309"; // amber-700
      syncBtn.style.borderColor = "#92400e"; // amber-800
      
      // Collapse UI smoothly after 2 seconds
      setTimeout(() => {
        const exitAnim = uiContainer.animate([
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(8px)' }
        ], { duration: 300, easing: 'ease-in', fill: 'forwards' });
        
        exitAnim.onfinish = () => {
          uiContainer.remove();
          isListening = false;
        };
      }, 2000);
    } else {
      console.error("Rerir Meet Extension Sync Error:", response?.error);
      const errMsg = response?.error || "";
      if (errMsg.includes("Failed to fetch") || errMsg.includes("Network")) {
        syncBtn.textContent = "Cannot reach server";
      } else {
        syncBtn.textContent = "Sync Failed";
      }
      syncBtn.style.backgroundColor = "#7f1d1d"; // red-900
      syncBtn.style.borderColor = "#b91c1c"; // red-700
      setTimeout(() => {
        syncBtn.textContent = originalText;
        syncBtn.style.backgroundColor = "#18181b";
        syncBtn.style.borderColor = "#27272a";
        syncBtn.disabled = false;
      }, 3000);
    }
  });
});

// ─── Pause / Resume Logic ─────────────────────────────────────────────────────
pauseBtn.addEventListener("click", () => {
  const indicator = header.querySelector("#rerir-indicator");
  const statusTxt = header.querySelector("#rerir-status");
  
  if (isListening) {
    stopListening();
    pauseBtn.textContent = "Resume";
    pauseBtn.style.color = "#fafafa";
    pauseBtn.style.backgroundColor = "#27272a";
    indicator.style.animation = "none";
    indicator.style.backgroundColor = "#52525b"; // gray
    statusTxt.textContent = "Paused";
  } else {
    startListening();
    pauseBtn.textContent = "Pause";
    pauseBtn.style.color = "#a1a1aa";
    pauseBtn.style.backgroundColor = "transparent";
    indicator.style.animation = "rerir-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite";
    indicator.style.backgroundColor = "#22c55e"; // green
    statusTxt.textContent = "Listening...";
  }
});

// ─── Minimize / Expand Logic ──────────────────────────────────────────────────
let isMinimized = false;
header.querySelector("#rerir-min-btn").addEventListener("click", (e) => {
  isMinimized = !isMinimized;
  if (isMinimized) {
    e.target.textContent = "[+]";
    bodyWrapper.style.display = "none";
  } else {
    e.target.textContent = "[-]";
    bodyWrapper.style.display = "flex";
  }
});

// ─── Page Visibility Logging ──────────────────────────────────────────────────
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    console.warn("Rerir Meet Capture: Tab is hidden. Caption capture may be throttled by the browser.");
  } else {
    console.log("Rerir Meet Capture: Tab is visible.");
  }
});
