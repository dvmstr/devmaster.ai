// Images de partage (1200×630) par langue → public/og/<langue>.png : l'accueil lui-même, cadré pour l'occasion.
// À relancer si le titre ou le premier logiciel changent :
//   npm run build && npm run preview -- --port 4399   (dans un autre terminal)
//   npx --package playwright node scripts/og/make-og.mjs
// Variables facultatives : SITE_ORIGIN (site à photographier), CHROMIUM (exécutable du navigateur).
import { chromium } from "playwright";
import path from "node:path";
import sharp from "sharp";

const origin = process.env.SITE_ORIGIN ?? "http://localhost:4399";
const out = path.resolve(import.meta.dirname, "../../public/og");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
await Promise.all(
  Object.entries({ en: "/", fr: "/fr/", zh: "/zh/" }).map(async ([locale, url]) => {
    // Animations réduites : le logiciel est posé, terminé. bypassCSP : pour ajouter les styles de cadrage.
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: "reduce", bypassCSP: true });
    await page.goto(origin + url);
    await page.addStyleTag({
      content: `.nav, .dock, .foot { display: none !important } .home, main { display: block !important; height: 630px !important; min-height: 0 !important }
        h1 { padding-top: 44px !important; font-size: 66px !important } .scene { height: 560px !important; margin: 44px 0 0 !important }`,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    const shot = await page.screenshot();
    await sharp(shot).resize(1200, 630).png({ palette: true, quality: 92, effort: 10 }).toFile(path.join(out, `${locale}.png`));
    console.log(locale, "ok");
  }),
);
await browser.close();
