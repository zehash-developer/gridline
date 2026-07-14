# Gridline — Layout Grid Overlay

A Chrome extension for defining a 12-column (or any-column) grid system —
site-wrapper, content-wrapper, column gap, and edge padding, per breakpoint —
and overlaying it as a pixel-labeled, semi-transparent guide on any live page.

## What's inside

```
src/                    Source — this is what you edit
  manifest.json         Manifest V3 config
  shared.js              Shared constants + pure layout math (used by all surfaces)
  grid-render.js          Shared grid-drawing DOM builder (content script + options preview)
  background.js          Service worker — per-site toggle state, badge, message relay
  content.js/.scss        Injects the overlay into the page
  popup.html/.scss/.js    Toolbar popup — quick on/off toggle + live stats
  options.html/.scss/.js  Full editor — breakpoints, live scaled preview
  styles/
    _tokens.scss            Every color as an SCSS variable — the single source of truth
    _root-vars.scss          Derives `:root { --x }` custom properties from tokens (popup/options only)
    _patterns.scss           Shared diagonal-stripe mixin (padding/gap fills)
    _mixins.scss             Shared font-stack + truncate mixins
  icons/                  16/48/128 px toolbar icons
dist/                   Build output — load this folder as the unpacked extension
build.js                Compiles src/*.scss -> dist/*.css and copies everything else
bookmarklet/            No-install alternative — see "Bookmarklet" below
```

## Build

```
npm install
npm run build      # one-off build into dist/
npm run watch       # rebuild on every src/ change
```

`build.js` compiles the top-level `*.scss` entry files (`content.scss`,
`popup.scss`, `options.scss`) to CSS and copies everything else in `src/`
(manifest, JS, HTML, icons) into `dist/` unchanged. `src/styles/` holds SCSS
partials only and is never copied itself — each entry file `@use`s what it
needs. Notably, `content.scss` (injected into third-party pages) `@use`s
`styles/tokens` directly to avoid emitting any `:root` CSS custom properties
that could collide with the host page's own; `popup.scss`/`options.scss`
(full-page extension surfaces, no such risk) `@use "styles/root-vars"`
instead — see [AGENTS.md](AGENTS.md) for the reasoning.

## Load it locally (unpacked)

1. Run `npm install && npm run build` (see above).
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `dist/` folder.
5. Click the Gridline icon in the toolbar → the popup opens. Click the
   settings icon (or "Edit grid system") to open the full editor and set up
   your breakpoints.
6. On any `http(s)://` page, open the popup and flip the switch to see the
   overlay. It's scoped per hostname, so it stays on for that site as you
   navigate, and off everywhere else until you turn it on there too.
7. Or just press **Alt+G** to toggle the overlay on the active tab without
   opening the popup — customizable at `chrome://extensions/shortcuts`.

While iterating, run `npm run watch` and hit the reload icon on the
extension card in `chrome://extensions` after each rebuild (Chrome doesn't
auto-reload unpacked extensions on file change).

### Versioning

`src/manifest.json`'s `version` (e.g. `1.0.2`) is the one you bump by hand
for a real release. Every build appends a 4th, auto-incrementing segment to
`dist/manifest.json` — e.g. `1.0.2.7` — but only when this build's output
actually differs from the last one, tracked via `.build-meta.json` (committed
to the repo so the counter persists across builds/clones; don't `.gitignore`
it). A `npm run watch` rebuild that produces byte-identical output leaves the
number alone. Bumping the base version in `src/manifest.json` resets the
counter back to `.1`.

## How the math works

For a given breakpoint:

- **site-wrapper** = `min(siteMaxWidth, viewportWidth)`, centered in the viewport.
- **padding** = the gutter from the site-wrapper edge to the content-wrapper edge (applied symmetrically on both sides).
- **content-wrapper** = `min(contentMaxWidth, siteWrapperWidth - 2 × padding)`, centered inside the site-wrapper.
- **column width** = `(contentWrapperWidth - (cols - 1) × gap) / cols`.

The overlay picks the widest breakpoint whose `minWidth` is ≤ the current
viewport width, recalculating live on resize.

The actual grid-drawing DOM (columns, gaps, padding zones, labels) is built
by shared functions in `grid-render.js`, used by both the live-page overlay
(`content.js`) and the options page's scaled preview canvas (`options.js`) —
they differ only in scale factor and which labels are shown.

## Appearance

The options page's Appearance panel lets you recolor the site outline,
columns, gaps, and padding independently, plus set an overall overlay
opacity. These are stored in `config.style` alongside the breakpoints and
apply to both the live overlay and the preview canvas.

## Import / export

Use **Export JSON** on the options page to download the current grid system
(breakpoints + appearance) as a `.json` file, and **Import JSON** to load one
— useful for sharing a spec across a team or between projects. An imported
file only needs to specify each breakpoint's `minWidth`, `siteMaxWidth`,
`contentMaxWidth`, `cols`, `gap`, and `padding` — names, ids, and appearance
are filled in with defaults if missing. Malformed or incomplete JSON is
rejected with an inline error; nothing is overwritten until it validates.

## Bookmarklet (no install required)

For browsers where extension installs are locked down (e.g. a company-managed
Edge), `bookmarklet/` builds a standalone version as a `javascript:` bookmark
— installing nothing, since a bookmark isn't an extension.

```
npm run bookmarklet
```

Compiles `bookmarklet/dist/gridline-bookmarklet.html`: open it locally and
drag the button to your bookmarks bar. Click the bookmark on any page to show
the overlay; click again to remove it. A prompt asks for a JSON config the
first time (paste one exported from the options page above, or leave it
blank for the default grid) and remembers it via `localStorage` for next
time. `bookmarklet/example-config.json` is a ready-to-paste example (the
default grid, generated straight from `gridlineDefaultConfig()`) if you just
want to see it working before customizing your own.

It reuses `shared.js` and `grid-render.js` verbatim (see `bookmarklet/build-bookmarklet.js`)
so the math and drawing are identical to the extension — what's different is
everything that depended on `chrome.*` APIs: no persistent per-site state, no
popup/options UI, and it has to re-inject on every click rather than staying
alive across navigations.

## Packaging for the Chrome Web Store

1. Bump `version` in `src/manifest.json` (and `package.json` to match) for a
   real release — this resets the auto build-number segment (see
   Versioning above) back to `.1`.
2. Run `npm run build`.
3. Zip the **contents** of `dist/` (not the folder itself):
   ```
   cd dist
   zip -r ../gridline.zip . -x "*.DS_Store"
   ```
4. In the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), create a new item and upload `gridline.zip`.
5. You'll need to fill in, for the listing:
   - **Store icon**: `src/icons/icon128.png`
   - **Screenshots**: capture the popup and the options editor (1280×800 or 640×400).
   - **Privacy practices / permission justifications** (the review form will ask why each permission is needed):
     - `storage` — save your grid system and per-site toggle state.
     - `activeTab` / `tabs` — read the current tab's hostname and URL so the toggle and badge reflect the active site.
     - `host_permissions: <all_urls>` — inject the overlay into the page you're inspecting, via the statically declared content script. Gridline does not read page content, collect analytics, or send any data off-device.
   - A single-purpose description, e.g.: "Gridline overlays a configurable, pixel-labeled column grid on any webpage so designers and developers can check layouts against their spec."
6. Submit for review.

## Notes

- All data (grid system + per-site toggle state) is stored locally via
  `chrome.storage` (`sync` for the grid system so it follows you across
  signed-in Chrome installs, `local` for per-site toggle state). Nothing is
  sent to a server.
- The overlay is `pointer-events: none`, so it never blocks interaction with
  the underlying page.
