/**
 * Avant chaque construction du site : la liste des démos à montrer, dans l'ordre du portail, et leurs photos, telles que le robot
 * (vitrine/) les y a laissées. Si le portail ne répond pas, ou pas en entier, on reprend ce que le site en ligne montre déjà
 * (devmaster.ai/vitrine). En production, si même cela manque, la construction échoue : Netlify garde alors le site en ligne, au
 * lieu de publier de vieilles photos. Ailleurs (aperçus, essais), celles du dépôt (public/vitrine) font l'affaire.
 */
import fs from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../public/vitrine");
const PORTAL = process.env.PORTAL ?? "https://portal.devmaster.ai";
const LIVE = process.env.LIVE ?? "https://devmaster.ai/vitrine/";
const strict = process.env.CONTEXT === "production";
const LANGUAGES = ["fr", "en", "zh"];

async function get(url, tries = 3) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    // Une adresse inconnue du site répond parfois une page.
    if (/\.(json|avif|webp)$/.test(url) && /html/.test(r.headers.get("content-type") ?? "")) throw new Error(`absente ${url}`);
    return Buffer.from(await r.arrayBuffer());
  } catch (e) {
    if (tries <= 1 || /^(4\d\d|absente)/.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 800));
    return get(url, tries - 1);
  }
}
const json = async (url) => JSON.parse(await get(url));
const exists = (file) => fs.access(path.join(OUT, file)).then(() => true, () => false);
/** Douze à la fois : le portail est loin, et ce sont de petits fichiers. Une erreur attend que les autres aient fini. */
async function each(list, go) {
  const left = [...list];
  let error;
  const worker = async () => { while (left.length && !error) await go(left.pop()).catch((e) => (error ??= e)); };
  await Promise.all(Array.from({ length: 12 }, worker));
  if (error) throw error;
}
/** Les images dont parle une fiche. */
const images = (sheet) => sheet.screens.flatMap((s) => [s.phone, s.wide]).filter(Boolean).flatMap((shot) => [shot.src, shot.bar?.src]).filter(Boolean).flatMap((name) => [`${name}.avif`, `${name}.webp`]);

/** Prend une démo quelque part. Tout ou rien : elle n'est remplacée que si l'on a tout reçu. */
async function take(slug, languages, sheetAt, imageAt) {
  const sheets = await Promise.all(languages.map(async (lang) => [lang, await get(sheetAt(lang))]));
  let fresh = 0;
  await each(new Set(sheets.flatMap(([, sheet]) => images(JSON.parse(sheet)))), async (name) => {
    if (await exists(`img/${name}`)) return;
    await fs.writeFile(path.join(OUT, "img", `${name}.part`), await get(imageAt(name)));
    await fs.rename(path.join(OUT, "img", `${name}.part`), path.join(OUT, "img", name));
    fresh++;
  });
  await fs.rm(path.join(OUT, slug), { recursive: true, force: true });
  await fs.mkdir(path.join(OUT, slug), { recursive: true });
  for (const [lang, sheet] of sheets) await fs.writeFile(path.join(OUT, slug, `${lang}.json`), sheet);
  return fresh;
}

async function photos() {
  const live = await json(`${LIVE}index.json`).then((i) => i.demos, () => []);
  const fromLive = (d) => take(d.slug, d.languages, (lang) => `${LIVE}${d.slug}/${lang}.json`, (name) => `${LIVE}img/${name}`);
  const demos = await json(`${PORTAL}/api/showcase`).then((s) => s.demos, (e) => {
    console.warn(`[photos] le portail ne répond pas (${e.message}) : la liste du site en ligne`);
    return live.map((d) => ({ ...d, industry: d.trade, photos: null }));
  });
  if (!demos.length) throw new Error("aucune démo à montrer");

  const cards = [];
  for (const { slug, name, summary, industry, photos } of demos) {
    const known = live.find((d) => d.slug === slug);
    let from = "du dépôt";
    try {
      if (photos) from = `du portail, ${await take(slug, photos.languages, (lang) => `${photos.base}${lang}.json`, (n) => photos.base + n)} image(s) nouvelle(s)`;
      else if (known) from = `du site en ligne, ${await fromLive(known)} image(s) nouvelle(s)`;
    } catch (e) {
      console.warn(`[photos] ${slug} : ${e.message}`);
      const again = known && photos ? await fromLive(known).then(() => true, () => false) : false;
      if (again) from = "du site en ligne";
      else if (strict) throw new Error(`les photos de ${slug} n'arrivent pas`);
    }
    const languages = [];
    for (const lang of LANGUAGES) if (await exists(`${slug}/${lang}.json`)) languages.push(lang);
    // Pas encore photographiée : elle viendra, dans l'heure.
    if (!languages.length) continue;
    const { trade } = JSON.parse(await fs.readFile(path.join(OUT, slug, `${languages[0]}.json`), "utf8"));
    cards.push({ slug, trade: trade ?? industry, name, summary, languages });
    console.log(`[photos] ${slug} : ${from}`);
  }
  if (!cards.length) throw new Error("aucune démo n'a de photos");
  await fs.writeFile(path.join(OUT, "index.json"), JSON.stringify({ demos: cards }, null, 1));
  // Une démo retirée s'en va pour de bon, avec ses images.
  const used = new Set(["index.json", "img", ...cards.map((c) => c.slug)]);
  for (const entry of await fs.readdir(OUT)) if (!used.has(entry)) await fs.rm(path.join(OUT, entry), { recursive: true });
  const kept = new Set();
  for (const { slug, languages } of cards) for (const lang of languages) for (const i of images(JSON.parse(await fs.readFile(path.join(OUT, slug, `${lang}.json`), "utf8")))) kept.add(i);
  for (const name of await fs.readdir(path.join(OUT, "img"))) if (!kept.has(name)) await fs.rm(path.join(OUT, "img", name));
}

await fs.mkdir(path.join(OUT, "img"), { recursive: true });
try {
  await photos();
} catch (e) {
  if (strict) {
    console.error(`[photos] ${e.message} : rien n'est publié, le site en ligne ne change pas`);
    process.exit(1);
  }
  console.warn(`[photos] on garde celles du dépôt : ${e.message}`);
}
