(async () => {
  const FALLBACK_VIEWPORT_WIDTH = 1280;
  const MAX_PREVIEW_COLUMNS = 12;

  const hostLabel = document.getElementById("hostLabel");
  const switchBtn = document.getElementById("switchBtn");
  const statBp = document.getElementById("statBp");
  const statCols = document.getElementById("statCols");
  const statGap = document.getElementById("statGap");
  const statPad = document.getElementById("statPad");
  const previewContent = document.getElementById("previewContent");
  const settingsBtn = document.getElementById("settingsBtn");
  const editLink = document.getElementById("editLink");
  const appVersion = document.getElementById("appVersion");

  appVersion.textContent = "v" + chrome.runtime.getManifest().version;

  let tab = null;
  let hostname = null;
  let config = null;

  function urlIsSupported(url) {
    if (!url) return false;
    return /^https?:\/\//.test(url);
  }

  async function getActiveTab() {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return activeTab;
  }

  function renderPreview(bp) {
    previewContent.innerHTML = "";
    const cols = bp ? Math.min(bp.cols, MAX_PREVIEW_COLUMNS) : 4;
    for (let i = 0; i < cols; i++) {
      const col = document.createElement("div");
      col.className = "preview__col";
      col.style.animationDelay = i * 0.06 + "s";
      previewContent.appendChild(col);
    }
  }

  function renderStats(bp) {
    if (!bp) {
      statBp.textContent = "—";
      statCols.textContent = "—";
      statGap.textContent = "—";
      statPad.textContent = "—";
      return;
    }
    statBp.textContent = bp.name;
    statCols.textContent = bp.cols;
    statGap.textContent = gridlineFormatPx(bp.gap);
    statPad.textContent = gridlineFormatPx(bp.padding);
  }

  async function loadConfig() {
    const store = await chrome.storage.sync.get(GRIDLINE_STORAGE_KEY);
    config = store[GRIDLINE_STORAGE_KEY] || gridlineDefaultConfig();
  }

  function setSwitch(isEnabled) {
    switchBtn.setAttribute("aria-checked", String(isEnabled));
  }

  async function getViewportWidth() {
    if (!tab) return FALLBACK_VIEWPORT_WIDTH;
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: GRIDLINE_MSG.GET_VIEWPORT });
      return res?.width || FALLBACK_VIEWPORT_WIDTH;
    } catch {
      return FALLBACK_VIEWPORT_WIDTH;
    }
  }

  async function init() {
    tab = await getActiveTab();
    const supported = tab && urlIsSupported(tab.url);
    if (supported) {
      hostname = new URL(tab.url).hostname;
      hostLabel.textContent = hostname;
    } else {
      hostLabel.textContent = "unsupported page";
      switchBtn.disabled = true;
      switchBtn.style.opacity = "0.4";
      switchBtn.style.cursor = "not-allowed";
    }

    await loadConfig();
    const viewportWidth = supported ? await getViewportWidth() : FALLBACK_VIEWPORT_WIDTH;
    const bp = supported
      ? gridlinePickBreakpoint(config.breakpoints, viewportWidth)
      : config.breakpoints[config.breakpoints.length - 1];
    renderPreview(bp);
    renderStats(bp);

    if (!supported) return;

    try {
      const res = await chrome.runtime.sendMessage({
        type: GRIDLINE_MSG.GET_STATE,
        tabId: tab.id,
        hostname
      });
      setSwitch(!!res?.enabled);
    } catch {
      // Background not ready yet (rare, first install) — leave the
      // switch in its default off state rather than throwing.
    }
  }

  switchBtn.addEventListener("click", async () => {
    if (!tab || !hostname) return;
    const current = switchBtn.getAttribute("aria-checked") === "true";
    const next = !current;
    setSwitch(next);
    try {
      await chrome.runtime.sendMessage({
        type: GRIDLINE_MSG.TOGGLE,
        tabId: tab.id,
        hostname,
        enabled: next
      });
    } catch {
      // Popup can close mid-flight (e.g. user clicks then immediately
      // clicks elsewhere) — the toggle still lands via storage, so this
      // is safe to swallow rather than surface as a console error.
    }
  });

  settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());
  editLink.addEventListener("click", () => chrome.runtime.openOptionsPage());

  init();
})();
