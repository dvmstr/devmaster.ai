// Images de partage (1200×630) par langue → public/og/<langue>.png : l'accueil lui-même, bloc de verre compris.
// À relancer si le titre ou le verre changent :
//   npm run build && npm run preview -- --port 4399   (dans un autre terminal)
//   npx --package playwright node scripts/og/make-og.mjs
// Variables facultatives : SITE_ORIGIN (site à photographier), CHROMIUM (exécutable du navigateur).
import { chromium } from "playwright";
import path from "node:path";
import sharp from "sharp";

const origin = process.env.SITE_ORIGIN ?? "http://localhost:4399";
const out = path.resolve(import.meta.dirname, "../../public/og");
const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args });
for (const [locale, url] of Object.entries({ en: "/", fr: "/fr/", zh: "/zh/" })) {
  // bypassCSP : pour ajouter les styles de cadrage. #lab : pas de repli sur une machine sans carte graphique.
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  const page = await context.newPage();
  await page.addInitScript(() => addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("style");
    s.textContent = `.nav, .dock, .foot { visibility: hidden !important } .home { margin-top: -30px; height: 800px !important } .title { font-size: 86px !important }`;
    document.head.append(s);
  }));
  await page.goto(`${origin}${url}#lab`);
  await page.waitForFunction(() => "world" in window);
  await page.locator("[data-say]").focus(); // le bloc vierge, qui reste
  await page.waitForTimeout(5000);
  await page.evaluate(() => (window.world.look(0.04, -0.12), document.querySelector("[data-toggle]").click()));
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector("[data-toggle]").click());
  await page.waitForTimeout(3500);
  await page.evaluate(() => document.querySelector("[data-toggle]").click()); // en pause : l'image fine
  await page.waitForTimeout(1500);
  await sharp(await page.screenshot()).png({ palette: true, quality: 95, effort: 10 }).toFile(path.join(out, `${locale}.png`));
  console.log(locale, "ok");
  await context.close();
}
await browser.close();
