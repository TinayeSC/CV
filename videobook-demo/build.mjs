/* Rebuilds videobook-demo/index.html from the Filmbook source (hologram.html).
 *
 *   node videobook-demo/build.mjs
 *
 * The demo has to run from a bare file:// with no server, so this bundles
 * three.js + the postprocessing passes into one inline module, and inlines
 * elements.json, click.mp3 and every referenced media/depth/mask image as
 * data: URIs. narration.mp3 and first5min.mp3 stay as sibling files (media
 * elements load fine from file://; base64-ing 9MB of audio into the HTML does
 * not). Edit SRC below if the source folder moves.
 */
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { execSync } from "node:child_process";

const SRC = "/Users/tinayesamuelchibanda/Github/videobook/visualising/slideshow_curated";
const DEMO = "/Users/tinayesamuelchibanda/Github/CV/videobook-demo";
const V = `${SRC}/vendor`;

const JSM_NAMES = [
  "CopyShader", "LuminosityHighPassShader", "OutputShader",
  "Pass", "FullScreenQuad", "MaskPass", "ClearMaskPass",
  "ShaderPass", "RenderPass", "EffectComposer", "UnrealBloomPass", "OutputPass",
];

function toIife(src) {
  const out = [];
  let inImport = false;
  for (const line of src.split("\n")) {
    if (inImport) { if (/from\s+['"]/.test(line)) inImport = false; continue; }
    if (/^import\s/.test(line)) { if (!/from\s+['"]/.test(line)) inImport = true; continue; }
    if (/^export\s*\{/.test(line)) { out.push(line.replace(/^export\s*\{/, "return {")); continue; }
    out.push(line);
  }
  return out.join("\n");
}

// ---- three.js: IIFE + namespace ------------------------------------------
const threeSrc = readFileSync(`${V}/three.module.js`, "utf8");
const THREE_NAMES = threeSrc.match(/^export\s*\{([\s\S]*?)\};/m)[1]
  .split(",").map((s) => s.trim()).filter(Boolean);
const threeIife = threeSrc.replace(/^export\s*\{/m, "return {");
// three re-exports a few names that shadow web-platform globals (Audio, Cache…).
// Keep those OUT of the flat destructure so app code still sees window.Audio etc.;
// they remain reachable as THREE.Audio. three's own internals are untouched — they
// live inside the IIFE above, not in this outer scope.
const SHADOWS = new Set(["Audio", "Cache"]);
const FLAT_NAMES = THREE_NAMES.filter((n) => !SHADOWS.has(n));
const DESTRUCT_THREE = `const { ${FLAT_NAMES.join(", ")} } = THREE;`;

function jsmBlock(rel) {
  const raw = readFileSync(`${V}/jsm/${rel}`, "utf8");
  const local = new Set();
  for (const m of raw.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]\.[^'"]+['"]/gm))
    m[1].split(",").forEach((s) => s.trim() && local.add(s.trim()));
  const dj = local.size ? `const { ${[...local].join(", ")} } = __X;` : "";
  return `Object.assign(__X, (function(){\n${DESTRUCT_THREE}\n${dj}\n${toIife(raw)}\n})());`;
}

// ---- app code -----------------------------------------------------------
const holo = readFileSync(`${SRC}/hologram.html`, "utf8");
const appFull = holo.split('<script type="module">')[1].split("</scr" + "ipt>")[0];
let app = appFull.split("\n").filter((l) => !/^import\s/.test(l)).join("\n");

// ---- inline data ------------------------------------------------------
const elements = readFileSync(`${SRC}/elements.json`, "utf8").trim();
const b64 = (p) => readFileSync(p).toString("base64");
const clickURI = `data:audio/mpeg;base64,${b64(`${SRC}/click.mp3`)}`;

const mime = (p) => (p.endsWith(".png") ? "image/png" : "image/jpeg");
const asset = {};
for (const e of JSON.parse(elements)) {
  const paths = [];
  if (e.image) paths.push(e.image);
  if (e.depth) { paths.push(e.depth); paths.push(e.depth.replace("depth/", "mask/")); }
  for (const rel of paths) {
    if (asset[rel]) continue;
    try { asset[rel] = `data:${mime(rel)};base64,${b64(`${SRC}/${rel}`)}`; }
    catch { /* referenced file missing in source — leave unmapped */ }
  }
}

// ---- surgical rewrites --------------------------------------------------
app = app.replace('fetch("click.mp3")', "fetch(__CLICK_URI)");
app = app.replace('fetch("elements.json").then(r => r.json())', "Promise.resolve(__ELEMENTS)");

// resolve texture urls through the inlined asset map (keeps e.depth string intact
// so the app's own `.replace("depth/","mask/")` still works)
app = app.replace(
  "  return new Promise(res => loader.load(url,",
  "  return new Promise(res => loader.load(__ASSET[url] || url,"
);

// narration.mp3 HEAD-probe fails on file://; fall back to an <audio> probe,
// which can load file:// media where fetch() cannot.
const narrOld = `fetch("narration.mp3", {method: "HEAD"})
  .then(r => { if(r.ok){ const t = audio.currentTime; audio.src = "narration.mp3";
                         audio.currentTime = t || 0; } })
  .catch(() => {});`;
const narrNew = `(() => {
  const swap = () => { const t = audio.currentTime; audio.src = "narration.mp3";
                       audio.currentTime = t || 0; };
  fetch("narration.mp3", {method: "HEAD"})
    .then(r => { if(r.ok) swap(); })
    .catch(() => {                     // file:// blocks fetch — probe via media element
      const p = new window.Audio(); p.preload = "metadata";
      p.addEventListener("loadedmetadata", swap, {once:true});
      p.addEventListener("error", () => {}, {once:true});
      p.src = "narration.mp3";
    });
})();`;
if (!app.includes(narrOld)) { console.error("narration block not matched"); process.exit(1); }
app = app.replace(narrOld, narrNew);

const preamble = `
const __CLICK_URI = ${JSON.stringify(clickURI)};
const __ELEMENTS = ${elements};
const __ASSET = ${JSON.stringify(asset)};
`;

const bundle = [
  "/* three.js r169 — bundled, offline, file:// safe */",
  `const THREE = (function(){\n${threeIife}\n})();`,
  DESTRUCT_THREE,
  "",
  "/* three/examples postprocessing — bundled */",
  "const __X = {};",
  jsmBlock("shaders/CopyShader.js"),
  jsmBlock("shaders/LuminosityHighPassShader.js"),
  jsmBlock("shaders/OutputShader.js"),
  jsmBlock("postprocessing/Pass.js"),
  jsmBlock("postprocessing/MaskPass.js"),
  jsmBlock("postprocessing/ShaderPass.js"),
  jsmBlock("postprocessing/RenderPass.js"),
  jsmBlock("postprocessing/EffectComposer.js"),
  jsmBlock("postprocessing/UnrealBloomPass.js"),
  jsmBlock("postprocessing/OutputPass.js"),
  `const { ${JSM_NAMES.join(", ")} } = __X;`,
  "",
  "/* ===== app ===== */",
  preamble,
  app,
].join("\n");

writeFileSync("/tmp/_bundle_check.mjs", bundle);
try {
  execSync("node --check /tmp/_bundle_check.mjs", { stdio: "pipe" });
  console.log("syntax OK");
} catch (err) {
  console.error("SYNTAX ERROR:\n", err.stderr?.toString() || err.message);
  process.exit(1);
}

const head = holo.split('<script type="importmap">')[0].trimEnd();
const html = head + '\n\n<script type="module">\n' + bundle + "\n</scr" + "ipt>\n";
writeFileSync(`${DEMO}/index.html`, html);
copyFileSync(`${SRC}/narration.mp3`, `${DEMO}/narration.mp3`);
copyFileSync(`${SRC}/first5min.mp3`, `${DEMO}/first5min.mp3`);
console.log("wrote index.html", (html.length / 1048576).toFixed(2), "MB",
            "| assets inlined:", Object.keys(asset).length);
