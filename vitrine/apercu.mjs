/**
 * Une planche pour régler un guide : chaque écran d'une démo à côté de l'Excel qu'on en tire, au téléphone puis sur ordinateur.
 *   node vitrine/apercu.mjs <dossier du robot> <démo> [langue]   → <dossier>/<démo>-<langue>.jpg
 */
import fs from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const [dir, slug, lang = "fr"] = process.argv.slice(2);
if (!slug) throw new Error("usage : node vitrine/apercu.mjs <dossier> <démo> [langue]");
const demo = await fs.readFile(join(dir, slug, `${lang}.json`), "utf8");
// Le même calcul que sur le site.
const excel = stripTypeScriptTypes(await fs.readFile(join(import.meta.dirname, "../src/scripts/excel.ts"), "utf8"));
const page = join(resolve(dir), `${slug}.html`);
await fs.writeFile(
  page,
  `<!doctype html><meta charset="utf-8"><style>
  body { margin: 14px; background: #3a3a3a; color: #ff0; font: 14px sans-serif; width: 2480px }
  .row { display: flex; gap: 14px; margin: 0 0 22px } .app { position: relative; overflow: hidden } .app img { position: absolute; left: 0; top: 0; width: 100% }
</style><script type="module">${excel}
const demo = ${demo.replaceAll("<", "\\u003c")};
const tabs = demo.screens.map((s) => s.title);
const doors = (shot) => [...new Set(shot?.spots.map((d) => d.to))].join(", ") || "aucune";
for (const s of demo.screens) {
  const title = document.createElement("p");
  title.textContent = s.id + " « " + s.title + " » — mène à, au téléphone : " + doors(s.phone) + " ; sur ordinateur : " + doors(s.wide);
  const row = Object.assign(document.createElement("div"), { className: "row" });
  document.body.append(title, row);
  for (const [format, W, H] of [["phone", 370, 470], ["wide", 810, 470]]) {
    const shot = s[format];
    if (!shot) continue;
    const k = W / shot.w;
    const app = Object.assign(document.createElement("div"), { className: "app" });
    app.style.cssText = "width:" + W + "px;height:" + H + "px";
    app.innerHTML = '<img src="img/' + shot.src + '.webp">' + (shot.bar ? '<img src="img/' + shot.bar.src + '.webp" style="top:auto;bottom:' + shot.bar.at[1] * k + "px;left:" + shot.bar.at[0] * k + "px;width:" + shot.bar.at[2] * k + 'px">' : "");
    const canvas = document.createElement("canvas");
    row.append(app, canvas);
    draw(canvas, shot, { W, H, x: 0, y: 0, scale: k, end: H, band: 30, formula: 0, letters: 20, left: 26, tabs: 24 }, { file: s.title + ".xlsx", title: s.title, tabs, notes: [] });
  }
}
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
document.title = "prêt";
</script>`,
);
const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const tab = await browser.newPage({ viewport: { width: 2510, height: 900 } });
tab.on("pageerror", (e) => console.error(e.message));
await tab.goto(pathToFileURL(page).href);
await tab.waitForFunction(() => document.title === "prêt");
const out = join(dir, `${slug}-${lang}.jpg`);
await tab.screenshot({ path: out, type: "jpeg", quality: 82, fullPage: true });
await browser.close();
await fs.rm(page);
console.log(out);
