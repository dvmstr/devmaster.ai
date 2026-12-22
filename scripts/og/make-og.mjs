// Images de partage (1200×630) par langue → public/og/<langue>.jpg : la page elle-même, à l'instant où la touche manque.
// Usage : npm run build && npx astro preview, puis, avec Playwright installé ailleurs que dans ce dépôt :
//   NODE_PATH=<dossier node_modules de Playwright> [CHROMIUM=<navigateur>] node scripts/og/make-og.mjs [http://localhost:4321]
// Sans carte graphique (serveur), le mur est dessiné par le processeur : une vingtaine de secondes par image.
import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = process.argv[2] ?? "http://localhost:4321";
const out = path.resolve(import.meta.dirname, "../../public/og");
/** L'instant photographié, en secondes : la touche est tombée, « Lequel ? » est écrit. */
const AT = 2.1;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
for (const [locale, url] of [["en", "/"], ["fr", "/fr/"], ["zh", "/zh/"]]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, bypassCSP: true });
  // Le temps avance image par image, à la demande, et seule la dernière est dessinée : l'instant est toujours le même.
  await page.addInitScript(() => {
    let now = 0;
    let queue = [];
    window.film = { draw: false };
    performance.now = () => now;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.film.step = (n) => {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        const calls = queue;
        queue = [];
        calls.forEach((f) => f(now));
      }
    };
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "blitFramebuffer", "texSubImage2D", "clear"]) {
      const real = gl[name];
      gl[name] = function (...args) {
        if (window.film.draw) return real.apply(this, args);
      };
    }
  });
  await page.goto(base + url);
  await page.addStyleTag({
    content: `:root { --g: 56px !important; --top: 104px !important; --title: 104px !important; --text: 30px !important }
      header nav, header .pill, footer, #steps { display: none !important } .brand { font-size: 19px } .brand b { font-size: 27px !important }
      header { top: 30px !important } #legend::after { animation: none !important }`,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async (frames) => {
    window.dispatchEvent(new Event("resize"));
    window.film.step(frames - 1);
    await new Promise((r) => setTimeout(r, 800));
    window.film.draw = true;
    window.film.step(1);
    window.film.draw = false;
  }, Math.round(AT * 60));
  await page.waitForTimeout(300);
  // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
  await sharp(await page.screenshot({ timeout: 90_000 })).resize(1200).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, `${locale}.jpg`));
  await page.close();
  console.log(locale, "ok");
}
await browser.close();
