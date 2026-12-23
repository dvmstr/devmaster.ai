/**
 * Une planche pour régler un guide : l'Excel qu'on tire de la première image, puis le film, une image toutes les demi-secondes,
 * avec la caméra et la main ; au téléphone, puis sur ordinateur.
 *   node vitrine/apercu.mjs <dossier du robot> <démo> [langue]   → <dossier>/<démo>-<langue>.jpg
 */
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { FORMATS } from "./files.mjs";

const [where, slug, lang = "fr"] = process.argv.slice(2);
if (!slug) throw new Error("usage : node vitrine/apercu.mjs <dossier> <démo> [langue]");
const dir = resolve(where);
const sheet = JSON.parse(await fs.readFile(join(dir, slug, `${lang}.json`), "utf8"));
const work = await fs.mkdtemp(join(dir, "planche-"));
const frames = {};
for (const f of FORMATS.filter((f) => sheet[f])) {
  execFileSync(ffmpeg.path, ["-loglevel", "error", "-i", join(dir, "img", `${sheet[f].film}.mp4`), "-vf", "fps=2", "-q:v", "2", join(work, `${f}-%03d.jpg`)]);
  frames[f] = (await fs.readdir(work)).filter((n) => n.startsWith(f)).sort();
}
// Les mêmes calculs que sur le site.
const code = async (name) => stripTypeScriptTypes(await fs.readFile(join(import.meta.dirname, `../src/scripts/${name}.ts`), "utf8")).replaceAll("export ", "");
await fs.writeFile(
  join(work, "page.html"),
  `<!doctype html><meta charset="utf-8"><style>
  body { margin: 12px; background: #3a3a3a; color: #ff0; font: 13px sans-serif; width: 1960px }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 20px } .shot { position: relative; overflow: hidden }
  .shot img { position: absolute; transform-origin: 0 0 } .shot b { position: absolute; left: 4px; bottom: 2px; font-size: 11px; text-shadow: 0 0 3px #000, 0 0 3px #000 }
  .shot i { position: absolute; border-radius: 50%; width: 22px; height: 22px; margin: -11px; background: #ff08; border: 2px solid #ff0 }
</style><script type="module">{${await code("excel")}; globalThis.draw = draw}{${await code("track")}; globalThis.view = view}
const sheet = ${JSON.stringify(sheet).replaceAll("<", "\\u003c")}, frames = ${JSON.stringify(frames)};
for (const [format, W, H] of [["phone", 236, 282], ["wide", 384, 240]]) {
  const film = sheet[format];
  if (!film) continue;
  const p = document.createElement("p");
  p.textContent = sheet.slug + " " + format + " « " + sheet.title + " » " + film.length + " s — " + (sheet.idea?.${lang} ?? sheet.idea?.fr ?? "sans idée");
  const row = Object.assign(document.createElement("div"), { className: "row" });
  document.body.append(p, row);
  const canvas = document.createElement("canvas");
  row.append(canvas);
  const big = format === "phone" ? 1.6 : 2.05;
  draw(canvas, film, { W: W * big, H: H * big, x: 26, y: 50, kx: (W * big - 26) / film.w, ky: (W * big - 26) / film.w, end: H * big - 24, band: 30, formula: 0, letters: 20, left: 26, tabs: 24 }, { file: sheet.title + ".xlsx", title: sheet.title, tabs: sheet.tabs, notes: [] });
  canvas.style.zoom = String(1 / big);
  const at = view(film, W, H);
  frames[format].forEach((src, i) => {
    const { x, y, z, hand } = at(i / 2);
    const shot = Object.assign(document.createElement("div"), { className: "shot" });
    shot.style.cssText = "width:" + W + "px;height:" + H + "px";
    shot.innerHTML = '<img src="' + src + '" width="' + film.w + '" height="' + film.h + '" style="transform:translate(' + x + "px," + y + "px) scale(" + z + ')"><b>' + (i / 2).toFixed(1) + "</b>" + (hand.near > 0.1 || format === "wide" ? '<i style="left:' + hand.x + "px;top:" + hand.y + "px;scale:" + (hand.down ? 0.7 : 1) + '"></i>' : "");
    row.append(shot);
  });
}
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
document.title = "prêt";
</script>`,
);
const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const tab = await browser.newPage({ viewport: { width: 1984, height: 900 } });
tab.on("pageerror", (e) => console.error(e.message));
await tab.goto(pathToFileURL(join(work, "page.html")).href);
await tab.waitForFunction(() => document.title === "prêt");
const out = join(dir, `${slug}-${lang}.jpg`);
await tab.screenshot({ path: out, type: "jpeg", quality: 84, fullPage: true });
await browser.close();
await fs.rm(work, { recursive: true });
console.log(out);
