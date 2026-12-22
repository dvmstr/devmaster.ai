#!/usr/bin/env node
/**
 * Envoie au portail les photos que le robot vient de prendre (dvmstr/devmaster-portal, src/server/demo-photos.ts) ; le portail
 * fait reconstruire le site. Toutes à la suite, une fois le robot passé : une seule reconstruction. PORTAL_TOKEN : le jeton de
 * son API interne, donné par /srv/ops/vitrine. PORTAL_INSIDE : un portail d'essai.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import { dirname, join, resolve } from "node:path";

/** Ce que le portail a déjà : la version de chaque démo, et depuis quand. */
export const STATE = process.env.STATE ?? join(os.homedir(), ".local/state/vitrine/envoyees.json");
/** À côté des photos : celles qui attendent de partir. */
export const READY = "a-envoyer.json";

/** Écrit à côté, puis en place : un disque plein ne laisse pas un fichier vide. */
async function write(file, data) {
  await fs.mkdir(dirname(file), { recursive: true });
  await fs.writeFile(`${file}.part`, JSON.stringify(data, null, 1));
  await fs.rename(`${file}.part`, file);
}
/** Le portail vu de l'intérieur : son API interne n'existe pas à son adresse publique. */
function inside() {
  const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
  const id = docker("ps", "-q", "--filter", "label=devmaster.demo=portal", "--filter", "label=com.docker.compose.service=web").split("\n")[0];
  const ip = id && docker("inspect", "-f", '{{(index .NetworkSettings.Networks "edge-portal").IPAddress}}', id);
  if (!ip) throw new Error("le portail ne tourne pas ici");
  return `http://${ip}:3000/api/internal/demo-photos`;
}

/** Le portail n'a pas, ou plus, cette démo sur le site : ses photos n'ont pas à partir. */
class Gone extends Error {}

async function send(at, out, slug) {
  const call = async (url, init = {}) => {
    const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${process.env.PORTAL_TOKEN ?? ""}`, ...init.headers }, signal: AbortSignal.timeout(30_000) });
    if (r.status === 404) throw new Gone(slug);
    if (!r.ok) throw new Error(`le portail répond ${r.status} (${init.method ?? "GET"} ${url.split("/").at(-1)})`);
    return r;
  };
  const sheets = (await fs.readdir(join(out, slug))).filter((f) => f.endsWith(".json"));
  const images = new Set();
  for (const sheet of sheets)
    for (const s of JSON.parse(await fs.readFile(join(out, slug, sheet), "utf8")).screens)
      for (const shot of [s.phone, s.wide]) for (const { src } of [shot, shot?.bar].filter(Boolean)) images.add(src);
  const { files: there } = await (await call(`${at}/${slug}`)).json();
  // Le nom d'une image est son contenu : celles qu'il a déjà ne repartent pas. Les fiches passent en dernier.
  const files = [...[...images].flatMap((n) => [`${n}.avif`, `${n}.webp`]), ...sheets];
  const news = files.filter((f) => f.endsWith(".json") || !there.includes(f));
  for (const f of news) await call(`${at}/${slug}/${f}`, { method: "PUT", body: await fs.readFile(join(out, f.endsWith(".json") ? slug : "img", f)) });
  await call(`${at}/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) });
  console.log(`  ${slug} envoyée : ${news.length} fichier(s) sur ${files.length}`);
}

if (import.meta.main) {
  const out = resolve(process.env.OUT ?? join(import.meta.dirname, "../public/vitrine"));
  const read = (file) => fs.readFile(file, "utf8").then(JSON.parse).catch(() => ({}));
  const [ready, sent] = [await read(join(out, READY)), await read(STATE)];
  let failed = false;
  if (!Object.keys(ready).length) console.log("  rien à envoyer");
  else {
    const at = process.env.PORTAL_INSIDE ?? inside();
    for (const [slug, version] of Object.entries(ready)) {
      try {
        await send(at, out, slug);
        sent[slug] = { version, at: Date.now() };
        await write(STATE, sent);
        delete ready[slug];
        await write(join(out, READY), ready);
      } catch (e) {
        if (e instanceof Gone) {
          console.log(`  ${slug} n'est pas sur le site : rien ne part`);
          delete ready[slug];
          await write(join(out, READY), ready);
          continue;
        }
        failed = true;
        console.error(`! ${slug} n'est pas partie : ${e.message}`);
      }
    }
  }
  if (failed) process.exit(1);
}
