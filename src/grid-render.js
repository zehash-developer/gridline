/* Gridline — shared grid-drawing DOM builder.
 * Used by both content.js (live page overlay, scale 1) and options.js
 * (scaled preview canvas), which only differ in scale factor, label
 * visibility, and how the caller positions the returned padding zones.
 */

function gridlineBuildLabel(text, variant) {
  const label = document.createElement("span");
  label.className = "gridline-label gridline-label--" + variant;
  label.textContent = text;
  return label;
}

/** Builds a single left/right padding-zone div sized for the given scale.
 * The caller is responsible for positioning it (site-edge relative for
 * the live overlay, content-edge relative for the preview canvas), since
 * that differs by context. */
function gridlineBuildPaddingZone(layout, opts) {
  const scale = opts?.scale ?? 1;
  const showLabel = opts?.showLabel ?? true;
  const zone = document.createElement("div");
  zone.className = "gridline-padding";
  zone.style.width = layout.sitePadding * scale + "px";
  if (showLabel) zone.appendChild(gridlineBuildLabel(gridlineFormatPx(layout.sitePadding), "padding"));
  return zone;
}

/** Appends the column + gap divs for `layout` into `container`, scaled by
 * opts.scale. Label visibility/thresholds are independently configurable
 * per element type since the live overlay and preview canvas show
 * different labels (e.g. the preview never labels gaps). */
function gridlineBuildColumnsAndGaps(container, layout, opts) {
  const scale = opts?.scale ?? 1;
  const showColLabels = opts?.showColLabels ?? true;
  const minColWidthForLabel = opts?.minColWidthForLabel ?? 0;
  const showGapLabels = opts?.showGapLabels ?? true;
  const minGapWidthForLabel = opts?.minGapWidthForLabel ?? 0;

  for (let i = 0; i < layout.cols; i++) {
    const colLeft = i * (layout.colWidth + layout.gap) * scale;
    const colWidth = layout.colWidth * scale;

    const col = document.createElement("div");
    col.className = "gridline-col";
    col.style.left = colLeft + "px";
    col.style.width = colWidth + "px";
    if (showColLabels && colWidth >= minColWidthForLabel) {
      col.appendChild(gridlineBuildLabel(gridlineFormatPx(layout.colWidth), "col"));
    }
    container.appendChild(col);

    if (i < layout.cols - 1 && layout.gap > 0) {
      const gapWidth = layout.gap * scale;
      const gapEl = document.createElement("div");
      gapEl.className = "gridline-gap";
      gapEl.style.left = colLeft + colWidth + "px";
      gapEl.style.width = gapWidth + "px";
      if (showGapLabels && gapWidth >= minGapWidthForLabel) {
        gapEl.appendChild(gridlineBuildLabel(gridlineFormatPx(layout.gap), "gap"));
      }
      container.appendChild(gapEl);
    }
  }
}

if (typeof module !== "undefined") {
  module.exports = {
    gridlineBuildLabel,
    gridlineBuildPaddingZone,
    gridlineBuildColumnsAndGaps
  };
}
