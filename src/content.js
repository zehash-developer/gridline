(() => {
  const ROOT_ID = "gridline-overlay-root";
  const HUD_ID = "gridline-hud-root";

  // Layout-affecting mutations on a page rarely need a same-frame reaction;
  // these bound how often a mutation-triggered render can happen.
  const MUTATION_DEBOUNCE_MS = 150;
  const MUTATION_MAX_WAIT_MS = 1000;

  // Below this gap width the label text wouldn't fit inside the gap zone.
  const MIN_GAP_WIDTH_FOR_LABEL = 18;
  // Padding zones under half a pixel aren't visually meaningful — skip them.
  const MIN_PADDING_TO_DRAW = 0.5;

  let config = null;
  let enabled = false;
  let resizeRaf = null;
  let mutationDebounce = null;
  let mutationMaxWait = null;
  let lastSignature = null;

  function hostname() {
    return location.hostname;
  }

  function removeOverlay() {
    // The HUD lives inside root now, so this single removal cleans up
    // everything the overlay ever inserts. Nothing is left behind.
    const existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();
  }

  /** Every overlay element is a plain div — this just saves repeating
   * `document.createElement("div")` at every call site. */
  function createOverlayDiv(className) {
    const node = document.createElement("div");
    node.className = className;
    return node;
  }

  function measureDocHeight() {
    // Never measure while our own overlay is in the DOM: an absolutely
    // positioned full-height element contributes to scrollHeight, so
    // measuring "through" a previous render would make the overlay's
    // height partly a function of its own previous height. That kind of
    // self-referential measurement is exactly what causes slow runaway
    // growth over time. Hide it for the one synchronous read, then
    // restore it immediately — no rebuild happens in between.
    const existing = document.getElementById(ROOT_ID);
    const prevDisplay = existing ? existing.style.display : "";
    if (existing) existing.style.display = "none";

    const docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
      window.innerHeight
    );

    if (existing) existing.style.display = prevDisplay;
    return docHeight;
  }

  function render() {
    if (!enabled || !config || !config.breakpoints?.length) {
      removeOverlay();
      lastSignature = null;
      return;
    }

    const viewportWidth = document.documentElement.clientWidth;
    const bp = gridlinePickBreakpoint(config.breakpoints, viewportWidth);
    const layout = gridlineComputeLayout(bp, viewportWidth);
    if (!layout) {
      removeOverlay();
      lastSignature = null;
      return;
    }

    const docHeight = measureDocHeight();

    // Skip the rebuild entirely if nothing that affects the drawing has
    // actually changed. This is what stops the mutation observer (below)
    // from turning into a self-sustaining render loop: most mutations on
    // a page don't change viewport width, doc height, or the active
    // breakpoint, so most scheduled renders become a no-op here instead
    // of a full DOM teardown/rebuild.
    const signature = bp.id + "|" + viewportWidth + "|" + Math.round(docHeight / 4);
    if (signature === lastSignature) {
      // Geometry is unchanged, so skip the DOM rebuild below — but style
      // (color/opacity) isn't part of the signature and can still have
      // changed (e.g. a CONFIG_UPDATED with no breakpoint edits), so it
      // still needs applying to whatever's already on screen.
      const existing = document.getElementById(ROOT_ID);
      if (existing) gridlineApplyStyleVars(existing, config.style);
      return;
    }
    lastSignature = signature;

    // Our own DOM writes below are themselves mutations. Disconnect the
    // observer first so inserting the overlay doesn't re-trigger itself,
    // then reconnect once the writes are done (still synchronous, so no
    // mutation from this block is ever queued for the observer).
    mo.disconnect();

    removeOverlay();

    const root = createOverlayDiv("gridline-root");
    root.id = ROOT_ID;
    root.style.height = docHeight + "px";
    gridlineApplyStyleVars(root, config.style);

    // Site wrapper boundary
    const site = createOverlayDiv("gridline-site");
    site.style.left = layout.siteOffset + "px";
    site.style.width = layout.siteWidth + "px";

    // Left/right padding zones (gutter between site edge and content edge)
    if (layout.sitePadding > MIN_PADDING_TO_DRAW) {
      const padLeft = gridlineBuildPaddingZone(layout, { showLabel: true });
      padLeft.style.left = "0px";
      site.appendChild(padLeft);

      const padRight = gridlineBuildPaddingZone(layout, { showLabel: true });
      padRight.style.right = "0px";
      site.appendChild(padRight);
    }

    // Content wrapper + columns
    const content = createOverlayDiv("gridline-content");
    content.style.left = layout.sitePadding + "px";
    content.style.width = layout.contentWidth + "px";

    gridlineBuildColumnsAndGaps(content, layout, {
      showColLabels: true,
      showGapLabels: true,
      minGapWidthForLabel: MIN_GAP_WIDTH_FOR_LABEL
    });

    site.appendChild(content);
    root.appendChild(site);

    // HUD badge — nested inside root (not a separate top-level element)
    // so a single removeOverlay() call always cleans up everything.
    const hud = createOverlayDiv("gridline-hud");
    hud.id = HUD_ID;
    hud.innerHTML =
      '<span class="gridline-hud__dot"></span>' +
      '<span class="gridline-hud__name">' + escapeHtml(bp.name) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>' + layout.cols + " col</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>site ' + gridlineFormatPx(layout.siteWidth) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>content ' + gridlineFormatPx(layout.contentWidth) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>gap ' + gridlineFormatPx(layout.gap) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>pad ' + gridlineFormatPx(layout.sitePadding) + "</span>" +
      '<span class="gridline-hud__sep">·</span>' +
      '<span>' + Math.round(viewportWidth) + "px viewport</span>";
    root.appendChild(hud);

    document.documentElement.appendChild(root);

    // Reconnect now that our synchronous writes are done — mutations from
    // the rest of the page will resume being observed immediately.
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  function scheduleRender() {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(render);
  }

  // Mutations from the page (chat widgets, ads, animations, infinite
  // scroll) can fire dozens of times a second. The overlay doesn't need
  // to react at 60fps to those — a short debounce avoids doing a
  // scrollHeight read (forces layout) and a signature check on every
  // single one, while still staying responsive to real layout changes.
  // A max-wait runs alongside it so a page that mutates continuously
  // (and never goes quiet long enough for the debounce to fire) still
  // gets refreshed at least once a second instead of going stale.
  function scheduleMutationRender() {
    if (mutationDebounce) clearTimeout(mutationDebounce);
    mutationDebounce = setTimeout(fireMutationRender, MUTATION_DEBOUNCE_MS);
    if (!mutationMaxWait) mutationMaxWait = setTimeout(fireMutationRender, MUTATION_MAX_WAIT_MS);
  }

  function fireMutationRender() {
    if (mutationDebounce) clearTimeout(mutationDebounce);
    if (mutationMaxWait) clearTimeout(mutationMaxWait);
    mutationDebounce = null;
    mutationMaxWait = null;
    scheduleRender();
  }

  function teardown() {
    mo.disconnect();
    removeOverlay();
    lastSignature = null;
  }

  function fullRender() {
    if (enabled) render();
    else teardown();
  }

  window.addEventListener("resize", scheduleRender, { passive: true });
  window.addEventListener("load", scheduleRender, { passive: true });

  const mo = new MutationObserver(() => {
    if (enabled) scheduleMutationRender();
  });
  // Not observing yet — render() starts/reconnects observation only once
  // there's actually something on screen worth watching for changes to.

  async function loadConfig() {
    const store = await chrome.storage.sync.get(GRIDLINE_STORAGE_KEY);
    config = store[GRIDLINE_STORAGE_KEY] || gridlineDefaultConfig();
  }

  async function loadEnabledState() {
    const store = await chrome.storage.local.get(GRIDLINE_SITES_KEY);
    const sites = store[GRIDLINE_SITES_KEY] || {};
    enabled = !!sites[hostname()];
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === GRIDLINE_MSG.TOGGLE) {
      enabled = !!message.enabled;
      fullRender();
      sendResponse({ ok: true });
    } else if (message?.type === GRIDLINE_MSG.CONFIG_UPDATED) {
      loadConfig().then(fullRender);
      sendResponse({ ok: true });
    } else if (message?.type === GRIDLINE_MSG.GET_VIEWPORT) {
      sendResponse({ width: document.documentElement.clientWidth });
    }
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes[GRIDLINE_STORAGE_KEY]) {
      config = changes[GRIDLINE_STORAGE_KEY].newValue || gridlineDefaultConfig();
      fullRender();
    }
    if (area === "local" && changes[GRIDLINE_SITES_KEY]) {
      const sites = changes[GRIDLINE_SITES_KEY].newValue || {};
      enabled = !!sites[hostname()];
      fullRender();
    }
  });

  (async function init() {
    await Promise.all([loadConfig(), loadEnabledState()]);
    fullRender();
  })();
})();
