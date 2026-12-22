// Images de partage (1200×630) par langue → public/og/<langue>.jpg : la page elle-même, un mardi à 14 h 20, sans ses liens.
// Usage : npm run build && npx astro preview, puis, avec Playwright installé ailleurs que dans ce dépôt :
//   NODE_PATH=<dossier node_modules de Playwright> [CHROMIUM=<navigateur>] node scripts/og/make-og.mjs [http://localhost:4321]
import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = process.argv[2] ?? "http://localhost:4321";
const out = path.resolve(import.meta.dirname, "../../public/og");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
for (const [locale, url, timezoneId] of [["en", "/", "Europe/London"], ["fr", "/fr/", "Europe/Paris"], ["zh", "/zh/", "Asia/Shanghai"]]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: "reduce", timezoneId, bypassCSP: true });
  // Toujours la même heure : l'image ne change que si la page change.
  await page.clock.setFixedTime(await page.evaluate(() => new Date(2027, 0, 12, 14, 20).getTime()));
  await page.goto(base + url);
  await page.addStyleTag({
    content: `:root { --g: 64px !important; --text: 25px !important; --h: 372px !important; --cap: 17svh !important }
      nav, .client, .act, footer, .answer svg { display: none !important } header { height: 96px !important; font-size: 21px !important }
      :root { --side1: 10.4 !important; --side2: 17.5 !important } :root:lang(zh) { --cap: 14.5svh !important }
      .low { bottom: 44px !important }`,
  });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForTimeout(500);
  // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
  await sharp(await page.screenshot()).resize(1200).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(out, `${locale}.jpg`));
  await page.close();
  console.log(locale, "ok");
}
await browser.close();
