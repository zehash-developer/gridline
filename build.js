const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const sass = require("sass");

const SRC = path.join(__dirname, "src");
const DIST = path.join(__dirname, "dist");
const BUILD_META_PATH = path.join(__dirname, ".build-meta.json");

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function compileScss(from, to) {
  const result = sass.compile(from, { style: "expanded" });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, result.css);
}

// Walks src/, copying everything as-is except:
//  - src/styles/**        (SCSS partials, imported by entry files, not needed at runtime)
//  - top-level *.scss      (compiled to dist/*.css instead of copied verbatim)
function build() {
  rmrf(DIST);
  const entries = fs.readdirSync(SRC, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(SRC, entry.name);

    if (entry.name === "styles") continue; // partials only, no runtime output
    if (entry.name === ".DS_Store") continue;

    if (entry.isDirectory()) {
      copyDir(srcPath, path.join(DIST, entry.name));
      continue;
    }

    if (entry.name.endsWith(".scss")) {
      const outName = entry.name.replace(/\.scss$/, ".css");
      compileScss(srcPath, path.join(DIST, outName));
      continue;
    }

    copyFile(srcPath, path.join(DIST, entry.name));
  }

  console.log("built ->", path.relative(__dirname, DIST));
  applyBuildVersion();
}

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

// Hashes every file in dist/, with manifest.json's own `version` field
// excluded — otherwise writing a bumped version would itself change the
// hash on the next build, bumping again forever.
function hashDist(manifestPath) {
  const hash = crypto.createHash("sha256");
  for (const file of listFiles(DIST).sort()) {
    hash.update(path.relative(DIST, file));
    if (file === manifestPath) {
      const { version, ...rest } = JSON.parse(fs.readFileSync(file, "utf8"));
      hash.update(JSON.stringify(rest));
    } else {
      hash.update(fs.readFileSync(file));
    }
  }
  return hash.digest("hex");
}

// Appends an auto-incrementing build number to dist/manifest.json's version
// (e.g. "1.0.2" -> "1.0.2.7"), but only bumps it when this build's output
// actually differs from the last one — reruns with no real changes (e.g.
// watch mode firing on an unrelated save) keep the same number. Bumping the
// base version in src/manifest.json resets the counter to .1.
function applyBuildVersion() {
  const manifestPath = path.join(DIST, "manifest.json");
  const raw = fs.readFileSync(manifestPath, "utf8");
  const baseVersion = JSON.parse(raw).version;

  let meta = { baseVersion: null, build: 0, hash: null };
  if (fs.existsSync(BUILD_META_PATH)) {
    try {
      meta = JSON.parse(fs.readFileSync(BUILD_META_PATH, "utf8"));
    } catch {
      // corrupt/missing state file — treat as first build
    }
  }

  const contentHash = hashDist(manifestPath);
  const baseVersionChanged = meta.baseVersion !== baseVersion;
  const changed = baseVersionChanged || meta.hash !== contentHash;
  const build = changed ? (baseVersionChanged ? 1 : meta.build + 1) : meta.build;
  const newVersion = `${baseVersion}.${build}`;

  // Text replace rather than JSON.stringify(manifest) — keeps dist/manifest.json's
  // formatting identical to src/manifest.json instead of Node's JSON.stringify
  // reflowing every array onto its own line.
  const updated = raw.replace(/"version"\s*:\s*"[^"]*"/, `"version": "${newVersion}"`);
  fs.writeFileSync(manifestPath, updated);
  fs.writeFileSync(BUILD_META_PATH, JSON.stringify({ baseVersion, build, hash: contentHash }, null, 2) + "\n");

  console.log(`version -> ${newVersion}${changed ? " (bumped)" : " (unchanged, dist matched last build)"}`);
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const fromPath = path.join(from, entry.name);
    const toPath = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(fromPath, toPath);
    else copyFile(fromPath, toPath);
  }
}

build();

if (process.argv.includes("--watch")) {
  console.log("watching src/ for changes...");
  let pending = null;
  fs.watch(SRC, { recursive: true }, () => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      try {
        build();
      } catch (err) {
        console.error(err.message);
      }
    }, 100);
  });
}
