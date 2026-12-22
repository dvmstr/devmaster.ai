/** Les photos d'une démo, envoyées au portail (dvmstr/devmaster-portal, src/server/demo-photos.ts), qui republie le site. */
import fs from "node:fs/promises";
import { join } from "node:path";

/** Le portail vu de l'intérieur : son API interne n'existe pas à son adresse publique. Le jeton vient de nuit.sh. */
function inside(running) {
  const c = running.find(({ Config: { Labels: l } }) => l["devmaster.demo"] === "portal" && l["com.docker.compose.service"] === "web");
  const ip = c?.NetworkSettings.Networks["edge-portal"]?.IPAddress;
  if (!ip) throw new Error("le portail ne tourne pas ici");
  return `http://${ip}:3000/api/internal/demo-photos`;
}

export async function send(running, out, slug, sheets) {
  // PORTAL_INSIDE : un portail d'essai.
  const at = `${process.env.PORTAL_INSIDE ?? inside(running)}/${slug}`;
  const headers = { Authorization: `Bearer ${process.env.PORTAL_TOKEN ?? ""}` };
  const call = async (url, init = {}) => {
    const r = await fetch(url, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`le portail répond ${r.status} (${init.method ?? "GET"} ${url.split("/").slice(-1)})`);
    return r;
  };
  const images = new Set(Object.values(sheets).flatMap(({ screens }) => screens.flatMap((s) => [s.phone, s.wide]).filter(Boolean).flatMap((shot) => [shot.src, shot.bar?.src]).filter(Boolean)));
  const { files: there } = await (await call(at)).json();
  const files = [...[...images].flatMap((n) => [`${n}.avif`, `${n}.webp`]), ...Object.keys(sheets).map((lang) => `${lang}.json`)];
  // Le nom d'une image est son contenu : celles qu'il a déjà ne repartent pas. Les fiches passent en dernier.
  const news = files.filter((f) => f.endsWith(".json") || !there.includes(f));
  for (const f of news) await call(`${at}/${f}`, { method: "PUT", body: await fs.readFile(join(out, f.endsWith(".json") ? slug : "img", f)) });
  await call(at, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) });
  console.log(`  ${slug} envoyée : ${news.length} fichier(s) sur ${files.length}`);
}
