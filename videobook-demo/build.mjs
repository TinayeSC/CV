/* Builds videobook-demo/index.html from src/.
 *
 *   node videobook-demo/build.mjs
 *
 * The demo has to run from a bare file:// with no server, so everything but the
 * narration is inlined: three.js r169 with its bloom passes (src/vendor-three.js,
 * already bundled), the app, the scene list, and each image and depth map as a
 * data: URI. narration.mp3 stays a sibling file.
 *
 * To project a different passage, replace src/elements.json, src/media and
 * src/depth with the output of the Filmbook pipeline.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const at = (p) => new URL(p, import.meta.url);
const text = (p) => readFileSync(at(`src/${p}`), "utf8");
const uri = (p, type) => `data:${type};base64,${readFileSync(at(`src/${p}`)).toString("base64")}`;

const elements = JSON.parse(text("elements.json"));
const asset = {};
for (const e of elements)
  for (const p of [e.image, e.depth])
    if (p && existsSync(at(`src/${p}`)))
      asset[p] ??= uri(p, p.endsWith(".png") ? "image/png" : "image/jpeg");

const js = [
  text("vendor-three.js"),
  `const __CLICK_URI = ${JSON.stringify(uri("click.mp3", "audio/mpeg"))};`,
  `const __ELEMENTS = ${JSON.stringify(elements)};`,
  `const __WORDS = ${JSON.stringify(JSON.parse(text("narration.json")))};`,
  `const __ASSET = ${JSON.stringify(asset)};`,
  text("app.js"),
].join("\n").replaceAll("</script", "<\\/script");

execFileSync(process.execPath, ["--check", "--input-type=module", "-"], { input: js });
const html = `${text("page.html").trimEnd()}\n<script type="module">\n${js}\n</script>\n</body>\n</html>\n`;
writeFileSync(at("index.html"), html);
console.log("index.html", (html.length / 1048576).toFixed(2), "MB,", Object.keys(asset).length, "assets");
