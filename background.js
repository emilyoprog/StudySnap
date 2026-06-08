// StudySnap — Background Service Worker
// Manages screenshot sessions (in-memory only, cleared on browser restart)

const sessions = {}; // tabId → { screenshots: [{dataUrl, title, url, timestamp}] }

// ── Message router ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = msg.tabId || sender.tab?.id;

  switch (msg.type) {

    case 'CAPTURE_VIEWPORT': {
      // Capture and store immediately
      captureViewport(tabId, msg.meta).then(sendResponse).catch(e => sendResponse({ error: e.message }));
      return true;
    }

    case 'CAPTURE_VIEWPORT_ONLY': {
      // Capture but do NOT store — returns dataUrl for client-side cropping
      captureOnly(tabId).then(sendResponse).catch(e => sendResponse({ error: e.message }));
      return true;
    }

    case 'SAVE_CROP': {
      const session = getSession(tabId);
      session.screenshots.push({
        dataUrl: msg.dataUrl,
        title: msg.title || 'Screenshot',
        url: msg.url || '',
        timestamp: Date.now(),
        index: session.screenshots.length + 1
      });
      sendResponse({ count: session.screenshots.length });
      return true;
    }

    case 'GET_SCREENSHOTS': {
      const session = getSession(tabId);
      sendResponse({ screenshots: session.screenshots });
      return true;
    }

    case 'DELETE_SCREENSHOT': {
      const session = getSession(tabId);
      session.screenshots.splice(msg.index, 1);
      session.screenshots.forEach((s, i) => { s.index = i + 1; });
      sendResponse({ count: session.screenshots.length });
      return true;
    }

    case 'CLEAR_SESSION': {
      if (sessions[tabId]) delete sessions[tabId];
      sendResponse({ ok: true });
      return true;
    }

    case 'GET_COUNT': {
      const session = getSession(tabId);
      sendResponse({ count: session.screenshots.length });
      return true;
    }

    default:
      sendResponse({ error: 'Unknown message type: ' + msg.type });
  }
});

// ── Helpers ─────────────────────────────────────────────────────────────────
function getSession(tabId) {
  if (!sessions[tabId]) sessions[tabId] = { screenshots: [] };
  return sessions[tabId];
}

async function captureViewport(tabId, meta = {}) {
  const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png', quality: 95 });
  const session = getSession(tabId);
  session.screenshots.push({
    dataUrl,
    title: meta.title || 'Screenshot',
    url: meta.url || '',
    timestamp: Date.now(),
    index: session.screenshots.length + 1
  });
  return { count: session.screenshots.length, dataUrl };
}

async function captureOnly(tabId) {
  // Just capture, no storage
  const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png', quality: 95 });
  return { dataUrl };
}

// Clean up session when tab closes
chrome.tabs.onRemoved.addListener((tabId) => {
  if (sessions[tabId]) delete sessions[tabId];
});
