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

// Defaults match the compile-time SCSS tokens, so an unstyled config
// renders identically to before this was configurable.
function gridlineDefaultStyle() {
  return {
    siteColor: "#4fd1c5",
    colColor: "#6c5ce7",
    gapColor: "#ff6b6b",
    paddingColor: "#ffb86c",
    opacity: 1
  };
}

function gridlineDefaultConfig() {
  return {
    name: "Untitled system",
    style: gridlineDefaultStyle(),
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

const GRIDLINE_BREAKPOINT_NUMBER_FIELDS = ["minWidth", "siteMaxWidth", "contentMaxWidth", "cols", "gap", "padding"];

/** Checks an uploaded JSON config has the shape gridlineComputeLayout needs.
 * Returns an error string, or null if valid. Kept separate from
 * gridlineNormalizeConfig() so callers can reject bad input before
 * touching anything (no partial import). */
function gridlineValidateConfig(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "Not a valid JSON object.";
  if (!Array.isArray(obj.breakpoints) || obj.breakpoints.length === 0) {
    return 'Missing a non-empty "breakpoints" array.';
  }
  for (let i = 0; i < obj.breakpoints.length; i++) {
    const bp = obj.breakpoints[i];
    if (!bp || typeof bp !== "object") return `Breakpoint ${i + 1} is not an object.`;
    for (const field of GRIDLINE_BREAKPOINT_NUMBER_FIELDS) {
      if (typeof bp[field] !== "number" || Number.isNaN(bp[field])) {
        return `Breakpoint ${i + 1}${bp.name ? ` ("${bp.name}")` : ""} is missing a numeric "${field}".`;
      }
    }
  }
  return null;
}

/** Fills in anything optional (ids, names, style) a validated config might
 * be missing — an uploaded JSON only has to specify the breakpoint math. */
function gridlineNormalizeConfig(obj) {
  const defaults = gridlineDefaultStyle();
  return {
    name: obj.name || "Untitled system",
    style: { ...defaults, ...(obj.style || {}) },
    breakpoints: obj.breakpoints.map((bp) => ({
      ...bp,
      id: bp.id || gridlineUid("bp"),
      name: bp.name || "Untitled"
    }))
  };
}

// Node/webpack-free export shim (no-op in browser <script> context, but
// keeps this file reusable if a build step is ever introduced).
if (typeof module !== "undefined") {
  module.exports = {
    gridlineDefaultConfig,
    gridlineDefaultStyle,
    gridlinePickBreakpoint,
    gridlineComputeLayout,
    gridlineFormatPx,
    gridlineUid,
    gridlineValidateConfig,
    gridlineNormalizeConfig,
    GRIDLINE_STORAGE_KEY,
    GRIDLINE_SITES_KEY,
    GRIDLINE_MSG
  };
}
