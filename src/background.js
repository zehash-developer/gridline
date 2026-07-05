importScripts("shared.js");

async function getEnabledSites() {
  const store = await chrome.storage.local.get(GRIDLINE_SITES_KEY);
  return store[GRIDLINE_SITES_KEY] || {};
}

async function setSiteEnabled(hostname, enabled) {
  const sites = await getEnabledSites();
  if (enabled) sites[hostname] = true;
  else delete sites[hostname];
  await chrome.storage.local.set({ [GRIDLINE_SITES_KEY]: sites });
}

function hostnameFromUrl(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

async function updateBadge(tabId, enabled) {
  // These two writes don't depend on each other — no reason to serialize them.
  await Promise.all([
    chrome.action.setBadgeText({ tabId, text: enabled ? "ON" : "" }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#6C5CE7" })
  ]);
}

/** Look up whether `url`'s hostname is enabled and reflect that on the
 * tab's badge. Shared by the tab-updated and tab-activated listeners
 * below, which both need to do exactly this. */
async function refreshBadgeForTab(tabId, url) {
  const hostname = hostnameFromUrl(url);
  if (!hostname) return;
  const sites = await getEnabledSites();
  await updateBadge(tabId, !!sites[hostname]);
}

/** Flip enabled state for a tab's hostname and propagate it (storage,
 * badge, content script). Shared by the popup's explicit TOGGLE message
 * (which already knows the next state) and the keyboard shortcut (which
 * has to look up the current state itself and invert it). */
async function applyToggle(tabId, hostname, enabled) {
  await setSiteEnabled(hostname, enabled);
  await updateBadge(tabId, enabled);
  chrome.tabs.sendMessage(tabId, { type: GRIDLINE_MSG.TOGGLE, enabled }).catch(() => {});
}

async function toggleActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const hostname = tab?.url ? hostnameFromUrl(tab.url) : null;
  if (!tab || !hostname) return;
  const sites = await getEnabledSites();
  await applyToggle(tab.id, hostname, !sites[hostname]);
}

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    const existing = await chrome.storage.sync.get(GRIDLINE_STORAGE_KEY);
    if (!existing[GRIDLINE_STORAGE_KEY]) {
      await chrome.storage.sync.set({ [GRIDLINE_STORAGE_KEY]: gridlineDefaultConfig() });
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === GRIDLINE_MSG.TOGGLE) {
      const { tabId, hostname, enabled } = message;
      await applyToggle(tabId, hostname, enabled);
      sendResponse({ ok: true });
    } else if (message?.type === GRIDLINE_MSG.GET_STATE) {
      const { tabId, hostname } = message;
      const sites = await getEnabledSites();
      const enabled = !!sites[hostname];
      await updateBadge(tabId, enabled);
      sendResponse({ enabled });
    } else if (message?.type === GRIDLINE_MSG.CONFIG_UPDATED) {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        if (tab.id) chrome.tabs.sendMessage(tab.id, { type: GRIDLINE_MSG.CONFIG_UPDATED }).catch(() => {});
      }
      sendResponse({ ok: true });
    }
  })();
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;
  refreshBadgeForTab(tabId, tab.url);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.url) return;
  refreshBadgeForTab(tabId, tab.url);
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-overlay") toggleActiveTab();
});
