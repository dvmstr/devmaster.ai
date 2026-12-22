// Images de partage (1200×630) par langue → public/og/<langue>.jpg : la page elle-même, le nom tiré à mi-hauteur.
// Usage : npm run build && npx astro preview, puis, avec Playwright installé ailleurs que dans ce dépôt :
//   NODE_PATH=<dossier node_modules de Playwright> [CHROMIUM=<navigateur>] node scripts/og/make-og.mjs [http://localhost:4321]
import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = process.argv[2] ?? "http://localhost:4321";
const out = path.resolve(import.meta.dirname, "../../public/og");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
await Promise.all(
  [["en", "/"], ["fr", "/fr/"], ["zh", "/zh/"]].map(async ([locale, url]) => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 525 }, deviceScaleFactor: 2.4, bypassCSP: true });
    await page.goto(base + url);
    // En grand : tout reste lisible dans la vignette d'une messagerie.
    await page.addStyleTag({
      content: `:root:root { --text: 31px; --row: 64px; --between: 15px; --head: 0px; --name: 32px }
        h1, .lead, .rule, .act, footer, header a, #brand::after { display: none !important } .day { visibility: hidden }
        main { display: block !important; padding: 266px 100px 0 !important }
        #app { width: 800px !important; min-width: 0 !important; margin: 0 !important }
        #brand { padding: 0 40px !important; line-height: 76px !important }`,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.documentElement.classList.contains("ready") && !document.documentElement.classList.contains("passing"));
    await page.mouse.move(500, 30);
    await page.mouse.down();
    await page.mouse.move(500, 30 + 246, { steps: 8 });
    await page.waitForTimeout(900);
    // Sous 300 Ko : au-delà, WhatsApp n'affiche pas l'aperçu.
    await sharp(await page.screenshot()).resize(1200).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(out, `${locale}.jpg`));
    await page.close();
    console.log(locale, "ok");
  }),
);
await browser.close();
