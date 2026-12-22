// Images de partage (1200×630) par langue → public/og/<langue>.jpg : la page elle-même, l'Excel en haut, l'appli en bas, et le
// nom entre les deux.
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
  const page = await browser.newPage({ viewport: { width: 1000, height: 525 }, deviceScaleFactor: 2.4, bypassCSP: true });
  await page.goto(base + url);
  // En grand : tout reste lisible dans la vignette d'une messagerie.
  await page.addStyleTag({
    content: `h1, .foot, footer, header a, #brand::after { display: none !important }
      main { padding: 0 !important } /* Sans la colonne du menu : le tableau, puis l'appli, en grand. */
      #app { position: absolute !important; inset: -218px 0 auto -272px; width: 1300px !important; height: 812px; max-width: none; max-height: none !important; margin: 0 !important; border-radius: 0 !important; flex: none !important }
      #brand { padding: 0 44px !important; font-size: 34px !important; line-height: 84px !important }`,
  });
  await page.waitForFunction(() => document.documentElement.classList.contains("ready") && !document.documentElement.classList.contains("passing"));
  await page.mouse.move(500, 42);
  await page.mouse.down();
  await page.mouse.move(500, 42 + 268, { steps: 8 });
  await page.waitForTimeout(700);
  // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
  await sharp(await page.screenshot()).resize(1200).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(out, `${locale}.jpg`));
  await page.close();
  console.log(locale, "ok");
}
await browser.close();
