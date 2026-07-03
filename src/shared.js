/* Gridline — shared constants + pure helpers.
 * Loaded as a plain script (no modules) so it works identically in the
 * popup, the options page, and the content script.
 */

const GRIDLINE_STORAGE_KEY = "gridline:config";
const GRIDLINE_SITES_KEY = "gridline:enabledSites";
const GRIDLINE_MSG = {
  TOGGLE: "gridline:toggle",
  CONFIG_UPDATED: "gridline:configUpdated",
  GET_STATE: "gridline:getState",
  GET_VIEWPORT: "gridline:getViewport"
};

function gridlineDefaultConfig() {
  return {
    name: "Untitled system",
    breakpoints: [
      {
        id: "bp-mobile",
        name: "Mobile",
        minWidth: 0,
        siteMaxWidth: 480,
        contentMaxWidth: 448,
        cols: 4,
        gap: 16,
        padding: 16
      },
      {
        id: "bp-tablet",
        name: "Tablet",
        minWidth: 768,
        siteMaxWidth: 992,
        contentMaxWidth: 928,
        cols: 8,
        gap: 20,
        padding: 32
      },
      {
        id: "bp-desktop",
        name: "Desktop",
        minWidth: 1200,
        siteMaxWidth: 1440,
        contentMaxWidth: 1200,
        cols: 12,
        gap: 24,
        padding: 40
      },
      {
        id: "bp-wide",
        name: "Wide",
        minWidth: 1600,
        siteMaxWidth: 1760,
        contentMaxWidth: 1440,
        cols: 12,
        gap: 24,
        padding: 64
      }
    ]
  };
}

/** Pick the widest breakpoint whose minWidth is <= the viewport width,
 * falling back to the smallest-minWidth breakpoint if none qualify.
 * Runs on every render, so this is a single O(n) pass with no sort and
 * no array copy rather than `[...breakpoints].sort(...)`. */
function gridlinePickBreakpoint(breakpoints, viewportWidth) {
  if (!breakpoints || breakpoints.length === 0) return null;
  let fallback = breakpoints[0];
  let best = null;
  for (const bp of breakpoints) {
    if (bp.minWidth < fallback.minWidth) fallback = bp;
    if (bp.minWidth <= viewportWidth && (!best || bp.minWidth > best.minWidth)) best = bp;
  }
  return best || fallback;
}

/**
 * Compute concrete pixel geometry for a breakpoint at a given viewport width.
 * Returns null if breakpoint is falsy.
 */
function gridlineComputeLayout(bp, viewportWidth) {
  if (!bp) return null;
  const siteWidth = Math.min(bp.siteMaxWidth, viewportWidth);
  const maxContentForSite = Math.max(0, siteWidth - bp.padding * 2);
  const contentWidth = Math.min(bp.contentMaxWidth, maxContentForSite);
  const cols = Math.max(1, bp.cols);
  const gap = Math.max(0, bp.gap);
  const totalGap = gap * (cols - 1);
  const colWidth = Math.max(0, (contentWidth - totalGap) / cols);
  const siteOffset = Math.max(0, (viewportWidth - siteWidth) / 2);

  return {
    breakpoint: bp,
    viewportWidth,
    siteWidth,
    contentWidth,
    cols,
    gap,
    colWidth,
    siteOffset,
    sitePadding: Math.max(0, (siteWidth - contentWidth) / 2)
  };
}

function gridlineFormatPx(pixels) {
  const rounded = Math.round(pixels * 10) / 10;
  return (Number.isInteger(rounded) ? rounded : rounded.toFixed(1)) + "px";
}

function gridlineUid(prefix) {
  return prefix + "-" + Math.random().toString(36).slice(2, 9);
}

// Node/webpack-free export shim (no-op in browser <script> context, but
// keeps this file reusable if a build step is ever introduced).
if (typeof module !== "undefined") {
  module.exports = {
    gridlineDefaultConfig,
    gridlinePickBreakpoint,
    gridlineComputeLayout,
    gridlineFormatPx,
    gridlineUid,
    GRIDLINE_STORAGE_KEY,
    GRIDLINE_SITES_KEY,
    GRIDLINE_MSG
  };
}
