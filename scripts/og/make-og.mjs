// Images de partage (1200×630) par langue → public/og/<langue>.png : la page elle-même, voile à demi levé.
// Usage : npm run build && npx astro preview, puis, avec Playwright installé ailleurs que dans ce dépôt :
//   NODE_PATH=<dossier node_modules de Playwright> [CHROMIUM=<navigateur>] node scripts/og/make-og.mjs [http://localhost:4321]
import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = process.argv[2] ?? "http://localhost:4321";
const root = path.resolve(import.meta.dirname, "../..");
/** Instant du dévoilement, en millisecondes après le début du geste. */
const MOMENT = 760;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [locale, url] of [["en", "/"], ["fr", "/fr/"], ["zh", "/zh/"]]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  // Le temps n'avance que quand on le demande : l'image est la même à chaque passage.
  await page.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    let now = 0;
    let id = 0;
    let queue = [];
    const add = (run, at) => (queue.push({ id: ++id, run, at }), id);
    window.setTimeout = (f, ms = 0) => add(f, now + Math.max(0, ms));
    window.requestAnimationFrame = (f) => add(() => f(now + 1), now + 1000 / 60);
    window.clearTimeout = window.cancelAnimationFrame = (i) => (queue = queue.filter((e) => e.id !== i));
    Math.random = () => 0.5;
    // La page renonce au voile sans carte graphique ; ici, on le veut quand même.
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return context.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
    };
    // Sans carte graphique, dessiner est lent : on ne dessine que la fin.
    let drawing = false;
    for (const name of ["drawElements", "drawArrays"]) {
      const draw = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        if (drawing) draw.apply(this, args);
      };
    }
    window.advance = async (until, final = false) => {
      for (;;) {
        drawing = final && until - now < 60;
        await new Promise((done) => real(done, 0));
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        if (!queue.length || queue[0].at > until) break;
        const next = queue.shift();
        now = next.at;
        next.run();
      }
      now = until;
    };
  });
  await page.goto(base + url);
  await page.addStyleTag({
    content: `.page { grid-template-rows: 84px 1fr 70px 0 !important; --gutter: 64px !important }
      nav, .signin, .dock, .now > *, footer, .lead { visibility: hidden !important } .dock, .lead { display: none !important }
      .brand { font-size: 26px !important } h1 { font-size: 56px !important }`,
  });
  // Le geste commence quand la phrase est tapée.
  const phrase = await page.evaluate(() => JSON.parse(document.getElementById("data").textContent).slides[0].phrase);
  let time = 0;
  while ((await page.evaluate(() => document.getElementById("ghost").textContent)) !== phrase) await page.evaluate((t) => window.advance(t), (time += 50));
  await page.evaluate((t) => window.advance(t, true), time + 480 + MOMENT);
  // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
  await sharp(await page.screenshot()).png({ palette: true, quality: 92 }).toFile(path.join(root, `public/og/${locale}.png`));
  await page.close();
  console.log(locale, "ok");
}
await browser.close();
