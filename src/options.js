(() => {
  const bpList = document.getElementById("bpList");
  const addBreakpointBtn = document.getElementById("addBreakpoint");
  const deleteBpBtn = document.getElementById("deleteBp");
  const systemNameInput = document.getElementById("systemName");
  const saveIndicator = document.getElementById("saveIndicator");
  const bpNameInput = document.getElementById("bpName");
  const activeBpLabel = document.getElementById("activeBpLabel");
  const canvasSite = document.getElementById("canvasSite");
  const canvasContent = document.getElementById("canvasContent");
  const computedRow = document.getElementById("computedRow");
  const viewportTabs = document.getElementById("viewportTabs");
  const previewCanvas = document.getElementById("previewCanvas");
  const exportBtn = document.getElementById("exportBtn");
  const importBtn = document.getElementById("importBtn");
  const importFile = document.getElementById("importFile");
  const importError = document.getElementById("importError");
  const opacityValue = document.getElementById("opacityValue");

  const fields = {
    minWidth: document.getElementById("f-minWidth"),
    siteMaxWidth: document.getElementById("f-siteMaxWidth"),
    contentMaxWidth: document.getElementById("f-contentMaxWidth"),
    cols: document.getElementById("f-cols"),
    gap: document.getElementById("f-gap"),
    padding: document.getElementById("f-padding")
  };

  const styleFields = {
    siteColor: document.getElementById("style-siteColor"),
    colColor: document.getElementById("style-colColor"),
    gapColor: document.getElementById("style-gapColor"),
    paddingColor: document.getElementById("style-paddingColor"),
    opacity: document.getElementById("style-opacity")
  };

  let config = gridlineDefaultConfig();
  let activeId = null;
  let previewViewport = 1440;
  let saveTimer = null;

  const CANVAS_MAX_PX = 900; // canvas draws at a fixed scale down from this reference width

  function sortedBreakpoints() {
    return [...config.breakpoints].sort((a, b) => a.minWidth - b.minWidth);
  }

  function getActive() {
    return config.breakpoints.find((b) => b.id === activeId) || null;
  }

  function renderSidebar() {
    bpList.innerHTML = "";
    for (const bp of sortedBreakpoints()) {
      const li = document.createElement("li");
      li.className = "bp-item" + (bp.id === activeId ? " is-active" : "");
      li.dataset.bpId = bp.id;

      const main = document.createElement("div");
      main.className = "bp-item__main";

      const name = document.createElement("span");
      name.className = "bp-item__name";
      name.textContent = bp.name || "Untitled";

      const min = document.createElement("span");
      min.className = "bp-item__min";
      min.textContent = "≥ " + gridlineFormatPx(bp.minWidth);

      main.append(name, min);

      const cols = document.createElement("span");
      cols.className = "bp-item__cols";
      cols.textContent = bp.cols + " col";

      li.append(main, cols);
      bpList.appendChild(li);
    }
  }

  function selectBreakpoint(id) {
    activeId = id;
    const bp = getActive();
    if (!bp) return;
    bpNameInput.value = bp.name;
    fields.minWidth.value = bp.minWidth;
    fields.siteMaxWidth.value = bp.siteMaxWidth;
    fields.contentMaxWidth.value = bp.contentMaxWidth;
    fields.cols.value = bp.cols;
    fields.gap.value = bp.gap;
    fields.padding.value = bp.padding;
    deleteBpBtn.disabled = config.breakpoints.length <= 1;
    renderSidebar();
    renderPreview();
  }

  function scale() {
    return Math.min(1, CANVAS_MAX_PX / previewViewport);
  }

  function renderPreview() {
    const bp = gridlinePickBreakpoint(config.breakpoints, previewViewport);
    if (!bp) return;
    activeBpLabel.textContent = bp.name + " active at " + previewViewport + "px";

    const layout = gridlineComputeLayout(bp, previewViewport);
    const s = scale();

    gridlineApplyStyleVars(previewCanvas, config.style);
    canvasSite.style.width = layout.siteWidth * s + "px";
    canvasContent.innerHTML = "";
    canvasContent.style.left = layout.sitePadding * s + "px";
    canvasContent.style.width = layout.contentWidth * s + "px";

    if (layout.sitePadding > 0.5) {
      const padLeft = gridlineBuildPaddingZone(layout, { scale: s, showLabel: false });
      padLeft.style.left = -layout.sitePadding * s + "px";
      canvasContent.appendChild(padLeft);

      const padRight = gridlineBuildPaddingZone(layout, { scale: s, showLabel: false });
      padRight.style.left = layout.contentWidth * s + "px";
      canvasContent.appendChild(padRight);
    }

    gridlineBuildColumnsAndGaps(canvasContent, layout, {
      scale: s,
      showColLabels: true,
      minColWidthForLabel: 22,
      showGapLabels: false
    });

    computedRow.innerHTML = "";
    const pills = [
      ["viewport", previewViewport + "px"],
      ["site-wrapper", gridlineFormatPx(layout.siteWidth)],
      ["content-wrapper", gridlineFormatPx(layout.contentWidth)],
      ["column width", gridlineFormatPx(layout.colWidth)],
      ["padding", gridlineFormatPx(layout.sitePadding)]
    ];
    for (const [label, value] of pills) {
      const pill = document.createElement("span");
      pill.className = "computed__pill";
      pill.innerHTML = label + ": <b>" + value + "</b>";
      computedRow.appendChild(pill);
    }
  }

  function readFieldsIntoActive() {
    const bp = getActive();
    if (!bp) return;
    bp.name = bpNameInput.value.trim() || "Untitled";
    bp.minWidth = clampNumber(fields.minWidth.value, 0);
    bp.siteMaxWidth = clampNumber(fields.siteMaxWidth.value, 0);
    bp.contentMaxWidth = clampNumber(fields.contentMaxWidth.value, 0);
    bp.cols = Math.max(1, Math.round(clampNumber(fields.cols.value, 1)));
    bp.gap = clampNumber(fields.gap.value, 0);
    bp.padding = clampNumber(fields.padding.value, 0);
    renderSidebar();
    renderPreview();
    scheduleSave();
  }

  function clampNumber(v, min) {
    const n = parseFloat(v);
    if (Number.isNaN(n)) return min;
    return Math.max(min, n);
  }

  function readStyleFieldsIntoConfig() {
    config.style = {
      siteColor: styleFields.siteColor.value,
      colColor: styleFields.colColor.value,
      gapColor: styleFields.gapColor.value,
      paddingColor: styleFields.paddingColor.value,
      opacity: clampNumber(styleFields.opacity.value, 0) / 100
    };
    opacityValue.textContent = styleFields.opacity.value + "%";
    renderPreview();
    scheduleSave();
  }

  function applyStyleFieldsFromConfig() {
    const style = { ...gridlineDefaultStyle(), ...(config.style || {}) };
    styleFields.siteColor.value = style.siteColor;
    styleFields.colColor.value = style.colColor;
    styleFields.gapColor.value = style.gapColor;
    styleFields.paddingColor.value = style.paddingColor;
    styleFields.opacity.value = Math.round(style.opacity * 100);
    opacityValue.textContent = styleFields.opacity.value + "%";
  }

  function showImportError(message) {
    importError.textContent = message;
    importError.hidden = !message;
  }

  function exportConfig() {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const filename = (config.name || "gridline-system").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gridline-system";
    const link = document.createElement("a");
    link.href = url;
    link.download = filename + ".json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function importConfig(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch {
        showImportError("That file isn't valid JSON.");
        return;
      }
      const error = gridlineValidateConfig(parsed);
      if (error) {
        showImportError(error);
        return;
      }
      showImportError(null);
      config = gridlineNormalizeConfig(parsed);
      systemNameInput.value = config.name;
      applyStyleFieldsFromConfig();
      const sorted = sortedBreakpoints();
      selectBreakpoint(sorted[sorted.length - 1].id);
      scheduleSave();
    };
    reader.readAsText(file);
  }

  function scheduleSave() {
    saveIndicator.textContent = "saving…";
    saveIndicator.classList.add("is-saving");
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      config.name = systemNameInput.value.trim() || "Untitled system";
      await chrome.storage.sync.set({ [GRIDLINE_STORAGE_KEY]: config });
      chrome.runtime.sendMessage({ type: GRIDLINE_MSG.CONFIG_UPDATED });
      saveIndicator.textContent = "saved";
      saveIndicator.classList.remove("is-saving");
    }, 350);
  }

  function addBreakpoint() {
    const sorted = sortedBreakpoints();
    const widest = sorted[sorted.length - 1];
    const newBp = {
      id: gridlineUid("bp"),
      name: "New breakpoint",
      minWidth: widest ? widest.minWidth + 200 : 0,
      siteMaxWidth: widest ? widest.siteMaxWidth : 1200,
      contentMaxWidth: widest ? widest.contentMaxWidth : 1120,
      cols: widest ? widest.cols : 12,
      gap: widest ? widest.gap : 24,
      padding: widest ? widest.padding : 40
    };
    config.breakpoints.push(newBp);
    selectBreakpoint(newBp.id);
    scheduleSave();
  }

  function deleteActiveBreakpoint() {
    if (config.breakpoints.length <= 1) return;
    config.breakpoints = config.breakpoints.filter((b) => b.id !== activeId);
    const sorted = sortedBreakpoints();
    selectBreakpoint(sorted[0].id);
    scheduleSave();
  }

  function wireFieldEvents() {
    Object.values(fields).forEach((input) => {
      input.addEventListener("input", readFieldsIntoActive);
    });
    bpNameInput.addEventListener("input", readFieldsIntoActive);
    systemNameInput.addEventListener("input", scheduleSave);
    addBreakpointBtn.addEventListener("click", addBreakpoint);
    deleteBpBtn.addEventListener("click", deleteActiveBreakpoint);

    // One delegated listener for the whole list rather than re-attaching
    // a listener to every <li> on every renderSidebar() call (which runs
    // on every keystroke via readFieldsIntoActive).
    bpList.addEventListener("click", (e) => {
      const item = e.target.closest(".bp-item");
      if (item?.dataset.bpId) selectBreakpoint(item.dataset.bpId);
    });

    viewportTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".viewport-tab");
      if (!btn) return;
      previewViewport = parseInt(btn.dataset.w, 10);
      [...viewportTabs.children].forEach((c) => c.classList.toggle("is-active", c === btn));
      renderPreview();
    });

    Object.values(styleFields).forEach((input) => {
      input.addEventListener("input", readStyleFieldsIntoConfig);
    });

    exportBtn.addEventListener("click", exportConfig);
    importBtn.addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", () => {
      const file = importFile.files[0];
      importFile.value = ""; // allow re-selecting the same file next time
      if (file) importConfig(file);
    });
  }

  async function init() {
    const store = await chrome.storage.sync.get(GRIDLINE_STORAGE_KEY);
    config = store[GRIDLINE_STORAGE_KEY] || gridlineDefaultConfig();
    systemNameInput.value = config.name || "Untitled system";
    applyStyleFieldsFromConfig();
    wireFieldEvents();
    const sorted = sortedBreakpoints();
    selectBreakpoint(sorted[sorted.length - 1].id);
  }

  init();
})();
