(function () {
  var ROOT_ID = "gridline-overlay-root";
  var HUD_ID = "gridline-hud-root";
  var STYLE_ID = "gridline-bookmarklet-style";
  var CONFIG_STORAGE_KEY = "gridline:bookmarklet:config";

  var MUTATION_DEBOUNCE_MS = 150;
  var MUTATION_MAX_WAIT_MS = 1000;
  var MIN_GAP_WIDTH_FOR_LABEL = 18;
  var MIN_PADDING_TO_DRAW = 0.5;

  // Clicking the bookmarklet while the overlay is already showing removes
  // it — a bookmarklet has no popup/switch to toggle from, so the click
  // itself has to be the toggle. No prompt on the way out, only on the way
  // in (below), so removing it is always instant.
  if (document.getElementById(ROOT_ID)) {
    document.getElementById(ROOT_ID).remove();
    return;
  }

  var config = loadConfig();
  if (!config) return; // prompt cancelled — don't show anything

  injectStyle();

  var enabled = true;
  var resizeRaf = null;
  var mutationDebounce = null;
  var mutationMaxWait = null;
  var lastSignature = null;

  function removeOverlay() {
    var existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();
  }

  function createOverlayDiv(className) {
    var node = document.createElement("div");
    node.className = className;
    return node;
  }

  function measureDocHeight() {
    var existing = document.getElementById(ROOT_ID);
    var prevDisplay = existing ? existing.style.display : "";
    if (existing) existing.style.display = "none";
    var docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
      window.innerHeight
    );
    if (existing) existing.style.display = prevDisplay;
    return docHeight;
  }

  function escapeHtml(str) {
    var d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  function render() {
    if (!enabled || !config || !config.breakpoints || !config.breakpoints.length) {
      removeOverlay();
      lastSignature = null;
      return;
    }

    var viewportWidth = document.documentElement.clientWidth;
    var bp = gridlinePickBreakpoint(config.breakpoints, viewportWidth);
    var layout = gridlineComputeLayout(bp, viewportWidth);
    if (!layout) {
      removeOverlay();
      lastSignature = null;
      return;
    }

    var docHeight = measureDocHeight();
    var signature = bp.id + "|" + viewportWidth + "|" + Math.round(docHeight / 4);
    if (signature === lastSignature) {
      var existingForStyle = document.getElementById(ROOT_ID);
      if (existingForStyle) gridlineApplyStyleVars(existingForStyle, config.style);
      return;
    }
    lastSignature = signature;

    mo.disconnect();
    removeOverlay();

    var root = createOverlayDiv("gridline-root");
    root.id = ROOT_ID;
    root.style.height = docHeight + "px";
    gridlineApplyStyleVars(root, config.style);

    var site = createOverlayDiv("gridline-site");
    site.style.left = layout.siteOffset + "px";
    site.style.width = layout.siteWidth + "px";

    if (layout.sitePadding > MIN_PADDING_TO_DRAW) {
      var padLeft = gridlineBuildPaddingZone(layout, { showLabel: true });
      padLeft.style.left = "0px";
      site.appendChild(padLeft);

      var padRight = gridlineBuildPaddingZone(layout, { showLabel: true });
      padRight.style.right = "0px";
      site.appendChild(padRight);
    }

    var content = createOverlayDiv("gridline-content");
    content.style.left = layout.sitePadding + "px";
    content.style.width = layout.contentWidth + "px";
    gridlineBuildColumnsAndGaps(content, layout, {
      showColLabels: true,
      showGapLabels: true,
      minGapWidthForLabel: MIN_GAP_WIDTH_FOR_LABEL
    });

    site.appendChild(content);
    root.appendChild(site);

    var hud = createOverlayDiv("gridline-hud");
    hud.id = HUD_ID;
    hud.innerHTML =
      '<span class="gridline-hud__dot"></span>' +
      '<span class="gridline-hud__name">' + escapeHtml(bp.name) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>" + layout.cols + " col</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>site " + gridlineFormatPx(layout.siteWidth) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>content " + gridlineFormatPx(layout.contentWidth) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>gap " + gridlineFormatPx(layout.gap) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>pad " + gridlineFormatPx(layout.sitePadding) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      "<span>" + Math.round(viewportWidth) + "px — click bookmarklet again to remove</span>";
    root.appendChild(hud);

    document.documentElement.appendChild(root);
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  function scheduleRender() {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(render);
  }

  function fireMutationRender() {
    if (mutationDebounce) clearTimeout(mutationDebounce);
    if (mutationMaxWait) clearTimeout(mutationMaxWait);
    mutationDebounce = null;
    mutationMaxWait = null;
    scheduleRender();
  }

  function scheduleMutationRender() {
    if (mutationDebounce) clearTimeout(mutationDebounce);
    mutationDebounce = setTimeout(fireMutationRender, MUTATION_DEBOUNCE_MS);
    if (!mutationMaxWait) mutationMaxWait = setTimeout(fireMutationRender, MUTATION_MAX_WAIT_MS);
  }

  var mo = new MutationObserver(function () {
    if (enabled) scheduleMutationRender();
  });

  window.addEventListener("resize", scheduleRender, { passive: true });

  function loadConfig() {
    var cachedRaw = null;
    try {
      cachedRaw = localStorage.getItem(CONFIG_STORAGE_KEY);
    } catch (e) {}

    var pasted = window.prompt(
      "Gridline config (JSON). Edit or paste a new one, or clear the field for the default grid:",
      cachedRaw || ""
    );
    if (pasted === null) return null; // cancelled

    if (!pasted.trim()) {
      var def = gridlineDefaultConfig();
      try {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(def));
      } catch (e) {}
      return def;
    }

    var parsed;
    try {
      parsed = JSON.parse(pasted);
    } catch (e) {
      window.alert("That wasn't valid JSON — showing the default grid instead.");
      return gridlineDefaultConfig();
    }

    var error = gridlineValidateConfig(parsed);
    if (error) {
      window.alert("Invalid config (" + error + ") — showing the default grid instead.");
      return gridlineDefaultConfig();
    }

    var normalized = gridlineNormalizeConfig(parsed);
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch (e) {}
    return normalized;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = GRIDLINE_BOOKMARKLET_CSS;
    document.head.appendChild(style);
  }

  render();
})();
