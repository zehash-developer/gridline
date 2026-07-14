const fs = require("fs");
const path = require("path");
const sass = require("sass");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const OUT_DIR = path.join(__dirname, "dist");

function build() {
  const sharedJs = fs.readFileSync(path.join(SRC, "shared.js"), "utf8");
  const gridRenderJs = fs.readFileSync(path.join(SRC, "grid-render.js"), "utf8");
  const runtime = fs.readFileSync(path.join(__dirname, "runtime.template.js"), "utf8");
  const css = sass.compile(path.join(SRC, "content.scss"), { style: "compressed" }).css;

  // One outer IIFE around everything: shared.js/grid-render.js declare
  // top-level const/function — a bookmarklet re-executes its full source
  // on every click, so without this wrapper a second click would throw
  // "already been declared" redeclaring those at the page's global scope.
  const bundle =
    "(function(){" +
    sharedJs +
    "\n" +
    gridRenderJs +
    "\nvar GRIDLINE_BOOKMARKLET_CSS = " +
    JSON.stringify(css) +
    ";\n" +
    runtime +
    "})();";

  const uri = "javascript:" + encodeURIComponent(bundle);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "gridline-bookmarklet.txt"), uri);
  fs.writeFileSync(path.join(OUT_DIR, "gridline-bookmarklet.html"), buildHtml(uri));

  console.log("built -> bookmarklet/dist (" + uri.length + " chars)");
}

function buildHtml(uri) {
  const escapedUri = uri.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Gridline bookmarklet</title>
    <style>
      body { font-family: -apple-system, sans-serif; max-width: 640px; margin: 60px auto; padding: 0 20px; color: #1a1a1a; }
      .bookmarklet { display: inline-block; padding: 10px 18px; background: #6c5ce7; color: #fff; border-radius: 8px; text-decoration: none; font-weight: 600; cursor: grab; }
      code { background: #f0f0f0; padding: 2px 6px; border-radius: 4px; }
      ol { line-height: 1.7; }
    </style>
  </head>
  <body>
    <h1>Gridline bookmarklet</h1>
    <p>For browsers where installing the extension isn't allowed (e.g. a company-managed Edge). No install required — this is just a bookmark.</p>
    <p><a class="bookmarklet" href="${escapedUri}">Gridline</a> &larr; drag this link to your bookmarks bar.</p>
    <ol>
      <li>Drag the button above onto your bookmarks bar (not click — it needs to be saved as a bookmark).</li>
      <li>On any page, click the bookmark to show the grid overlay.</li>
      <li>A prompt asks for a JSON config — leave it blank for the default 4-breakpoint grid, or paste one exported from the real extension's options page.</li>
      <li>Click the bookmark again to remove the overlay.</li>
    </ol>
    <p>Unlike the extension, this doesn't persist across page navigations or store per-site state — it's a one-shot inject-on-click tool.</p>
  </body>
</html>
`;
}

build();
