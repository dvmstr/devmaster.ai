/**
 * Avant chaque construction du site : les photos des démos, telles que le robot (vitrine/) les a laissées au portail, et la
 * liste des démos à montrer, dans l'ordre du portail. Rien ici ne peut empêcher le site de sortir : une démo qu'on n'arrive pas
 * à télécharger garde ses photos du dépôt (public/vitrine), et si le portail ne répond pas, tout reste comme dans le dépôt.
 */
import fs from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../public/vitrine");
const PORTAL = process.env.PORTAL ?? "https://portal.devmaster.ai";
const LANGUAGES = ["fr", "en", "zh"];

async function get(url, tries = 3) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return Buffer.from(await r.arrayBuffer());
  } catch (e) {
    if (tries <= 1) throw e;
    await new Promise((r) => setTimeout(r, 800));
    return get(url, tries - 1);
  }
}
const exists = (file) => fs.access(path.join(OUT, file)).then(() => true, () => false);
/** Douze à la fois : le portail est loin, et ce sont de petits fichiers. */
async function each(list, go) {
  const left = [...list];
  await Promise.all(Array.from({ length: 12 }, async () => { while (left.length) await go(left.pop()); }));
}
/** Les images dont parle une fiche. */
const images = (demo) => demo.screens.flatMap((s) => [s.phone, s.wide]).filter(Boolean).flatMap((shot) => [shot.src, shot.bar?.src]).filter(Boolean).flatMap((name) => [`${name}.avif`, `${name}.webp`]);

/** Tout ou rien : une démo n'est remplacée que si l'on a tout reçu. */
async function refresh({ slug, photos }) {
  const sheets = await Promise.all(photos.languages.map(async (lang) => [lang, await get(`${photos.base}${lang}.json`)]));
  const wanted = [...new Set(sheets.flatMap(([, sheet]) => images(JSON.parse(sheet))))];
  let fresh = 0;
  await each(wanted, async (name) => {
    if (await exists(`img/${name}`)) return;
    await fs.writeFile(path.join(OUT, "img", name), await get(photos.base + name));
    fresh++;
  });
  await fs.rm(path.join(OUT, slug), { recursive: true, force: true });
  await fs.mkdir(path.join(OUT, slug), { recursive: true });
  for (const [lang, sheet] of sheets) await fs.writeFile(path.join(OUT, slug, `${lang}.json`), sheet);
  console.log(`[photos] ${slug} : ${sheets.length} langue(s), ${fresh} image(s) nouvelle(s)`);
}

try {
  const { demos } = JSON.parse(await get(`${PORTAL}/api/showcase`));
  await fs.mkdir(path.join(OUT, "img"), { recursive: true });
  for (const demo of demos) if (demo.photos) await refresh(demo).catch((e) => console.warn(`[photos] ${demo.slug} garde ses photos du dépôt : ${e.message}`));
  const cards = [];
  for (const { slug, name, summary, industry } of demos) {
    const languages = [];
    for (const lang of LANGUAGES) if (await exists(`${slug}/${lang}.json`)) languages.push(lang);
    if (!languages.length) continue;
    const { trade } = JSON.parse(await fs.readFile(path.join(OUT, slug, `${languages[0]}.json`), "utf8"));
    cards.push({ slug, trade: trade ?? industry, name, summary, languages });
  }
  if (!cards.length) throw new Error("aucune démo n'a de photos");
  await fs.writeFile(path.join(OUT, "index.json"), JSON.stringify({ demos: cards }, null, 1));
  console.log(`[photos] à l'accueil : ${cards.map((c) => c.slug).join(", ")}`);
} catch (e) {
  console.warn(`[photos] on garde celles du dépôt : ${e.message}`);
}
