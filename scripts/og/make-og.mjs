// Images de partage (1200×630) par langue → public/og/<langue>.jpg : la page elle-même, au milieu de la métamorphose. L'idée est
// écrite dans la barre ; en haut l'Excel, en bas l'appli, et entre les deux ce qui est en train de changer.
// Usage : npm run build && npx astro preview, puis node scripts/og/make-og.mjs [http://localhost:4321]
// (le navigateur est celui du robot : voir vitrine/ dans le README)
import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(path.resolve(import.meta.dirname, "../../vitrine/package.json"))("playwright-core");
const base = process.argv[2] ?? "http://localhost:4321";
const out = path.resolve(import.meta.dirname, "../../public/og");

const browser = await chromium.launch();
for (const [locale, url] of [["en", "/?lang=en"], ["fr", "/fr/"], ["zh", "/zh/"]]) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2.4 });
  await page.clock.install({ time: Date.now() });
  // En grand : tout reste lisible dans la vignette d'une messagerie. Ni phrase, ni menus : le nom, l'appli, la barre.
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`h1, #trades, .login, #menu { visibility: hidden !important }
      #app { position: absolute !important; inset: 84px auto auto 50% !important; width: 1060px !important; height: 546px !important; max-height: none !important; margin: 0 0 0 -530px !important }
      #bar { position: absolute !important; bottom: 32px; --tall: 66px !important; --in: 7px !important; --text-size: 25px !important; width: 620px !important }
      #brand { padding: 0 32px !important; font-size: 36px !important; line-height: 80px !important }`);
    document.adoptedStyleSheets = [sheet];
  });
  await page.goto(base + url, { waitUntil: "networkidle" });
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 400));
  // La lumière arrive au milieu du tableau : on avance jusque-là, une image après l'autre.
  const light = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.getElementById("brand")).transform).f / innerHeight);
  for (let i = 0; i < 400 && !((await light()) < 0.53 && (await light()) > 0); i++) await page.clock.runFor(16);
  await page.waitForTimeout(500);
  // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
  await sharp(await page.screenshot({ clip: { x: 0, y: 235, width: 1000, height: 525 } })).resize(1200).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(out, `${locale}.jpg`));
  await page.close();
  console.log(locale, "ok");
}
await browser.close();
