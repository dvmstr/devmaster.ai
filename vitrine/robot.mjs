#!/usr/bin/env node
/**
 * Le robot de la vitrine. Il ouvre chaque démo depuis l'intérieur du serveur, photographie quelques écrans, au format
 * téléphone et au format ordinateur, et note ce qui y est écrit et où (survey.js). Le site en tire l'Excel d'avant et une
 * version de la démo qu'on peut explorer, sans jamais donner accès à la vraie.
 *
 *   node vitrine/robot.mjs                  les démos du portail marquées « devmaster.ai »
 *   node vitrine/robot.mjs escale nuvaxo    celles-là seulement
 *   OUT=/tmp/essai node vitrine/robot.mjs…  ailleurs que dans public/vitrine
 *
 * Une démo peut avoir un guide, demos/<nom>.json : par où entrer, quels écrans montrer, quoi retirer pour simplifier.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { survey } from "./survey.js";

const here = import.meta.dirname;
const OUT = resolve(process.env.OUT ?? join(here, "../public/vitrine"));
/** Vite fait pendant qu'on règle un guide, soigné la nuit. */
const EFFORT = Number(process.env.EFFORT ?? 5);
const PORTAL = "https://portal.devmaster.ai/api/showcase";
/** Une photo plus haute que l'écran au téléphone : on peut y faire défiler. */
const FORMATS = {
  phone: { width: 402, height: 874, scale: 3, long: 1500 },
  wide: { width: 1280, height: 800, scale: 2, long: 800 },
};
const LOCALES = { fr: "fr-FR", en: "en-GB", zh: "zh-CN" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Trouver la démo ----------

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", maxBuffer: 1 << 26 });
/** Son adresse sur le réseau privé des démos : la barrière du portail ne garde que l'adresse publique. */
function inside(slug, service) {
  const all = JSON.parse(docker("inspect", ...docker("ps", "-q").trim().split("\n")));
  const own = all.filter((c) => Object.entries(c.Config.Labels).some(([k, v]) => /^traefik\.http\.routers\..*\.rule$/.test(k) && v.includes(`${slug}.demo.devmaster.ai`)));
  const c = own.find((c) => c.Config.Labels["com.docker.compose.service"] === (service ?? "web")) ?? own[0];
  if (!c) throw new Error(`aucun conteneur pour ${slug}`);
  const port = Object.entries(c.Config.Labels).find(([k]) => k.endsWith(".loadbalancer.server.port"))?.[1] ?? "3000";
  return { ip: c.NetworkSettings.Networks.demos.IPAddress, port, version: c.Image };
}

// ---------- Se servir de la page ----------

const still = () => {
  for (const a of document.getAnimations()) {
    try {
      a.finish();
    } catch {
      a.cancel();
    }
  }
};
/** La page a fini d'arriver : plus de silhouettes grises, et ce qui est écrit ne change plus depuis une demi-seconde. */
async function settle(page, ms = 300) {
  await Promise.race([page.waitForLoadState("networkidle").catch(() => {}), wait(1500)]);
  let last = "";
  for (let calm = 0, tries = 0; calm < 2 && tries < 40; tries++) {
    await wait(250);
    const now = await page
      .evaluate(() => {
        const waiting = [...document.querySelectorAll("[class*=skeleton], [class*=shimmer], [class*=animate-pulse], [aria-busy=true]")].some((e) => e.checkVisibility() && e.getBoundingClientRect().height > 8);
        return waiting ? "" : `${location.href} ${document.body.innerText.length}`;
      })
      .catch(() => "");
    calm = now && now === last ? calm + 1 : 0;
    last = now;
  }
  await page.evaluate(() => document.fonts.ready.then(() => {})).catch(() => {});
  await wait(ms);
}
/** « Messages » : le premier bouton, lien ou onglet visible qui porte ce mot. Un sélecteur commence par « css= ». */
async function target(page, name) {
  if (name.startsWith("css=")) return page.locator(name).filter({ visible: true }).first();
  for (const role of ["button", "link", "tab"]) {
    const found = page.getByRole(role, { name }).filter({ visible: true });
    if (await found.count()) return found.first();
  }
  return page.getByText(name).filter({ visible: true }).first();
}
async function play(page, base, steps, format) {
  for (const step of steps) {
    if (step.only && step.only !== format) continue;
    if (step.goto) await page.goto(base + step.goto, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (step.click) await (await target(page, step.click)).click();
    if (step.fill) for (const [where, what] of Object.entries(step.fill)) await page.locator(where).first().fill(what);
    if (step.press) await page.keyboard.press(step.press);
    if (step.scroll) await page.evaluate(([where, x, y]) => document.querySelector(where)?.scrollBy(x, y), step.scroll);
    if (step.drag) {
      const [x, y, X, Y] = step.drag;
      await page.mouse.move(x, y);
      await page.mouse.down(step.button ? { button: step.button } : undefined);
      await page.mouse.move(X, Y, { steps: 12 });
      await page.mouse.up(step.button ? { button: step.button } : undefined);
    }
    await settle(page, step.wait);
  }
}
/** Une règle de style de plus, sans buter sur la politique de sécurité de la démo ; et de quoi tout remettre en place. */
const dress = (page, css) =>
  page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    (window.vitrine ??= []).push(sheet);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, css);
const undress = (page) =>
  page.evaluate(() => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => !window.vitrine?.includes(s));
    for (const e of document.querySelectorAll("[data-vitrine]")) delete e.dataset.vitrine;
  });
/** « Démo : données fictives, remises à zéro chaque nuit » : c'est vrai, mais ce n'est pas l'appli. */
const plain = () => {
  for (const e of document.querySelectorAll("body *")) {
    const r = e.getBoundingClientRect();
    if (r.height && r.height < 64 && /^(démo|demo|démonstration|demonstration|演示)\b/i.test(e.innerText?.trim() ?? "") && !e.querySelector("nav, h1")) e.dataset.vitrine = "gone";
  }
};

// ---------- Prendre un écran ----------

/** Les images s'encodent pendant que le robot continue sa visite. Leur nom est leur empreinte : inchangée, rien à republier. */
const encoding = [];
function save(png) {
  const name = createHash("sha256").update(png).digest("hex").slice(0, 12);
  const file = join(OUT, "img", name);
  encoding.push(
    fs.access(`${file}.webp`).catch(async () => {
      await sharp(png).avif({ quality: 58, effort: EFFORT, chromaSubsampling: "4:4:4" }).toFile(`${file}.avif`);
      await sharp(png).webp({ quality: 82, smartSubsample: true, effort: 4 }).toFile(`${file}.webp`);
    }),
  );
  return name;
}
async function shoot(page, format, css) {
  const { width, height, long } = FORMATS[format];
  await dress(page, `html{scrollbar-width:none!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none!important}nextjs-portal,[data-vitrine=gone]{display:none!important}${css}`);
  await page.evaluate(plain);
  await settle(page, 300);
  await page.evaluate(still);
  // Au téléphone, la barre du bas reste collée au bas de la fenêtre pendant qu'on fait défiler : elle est prise à part. Les
  // boutons flottants, eux, ne sont pas dans la photo.
  const bar = await page.evaluate(
    ([phone, H]) => {
      let bar;
      for (const e of document.querySelectorAll("body *")) {
        const s = getComputedStyle(e);
        if (s.position !== "fixed" || s.visibility === "hidden" || s.display === "none") continue;
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || r.width * r.height > innerWidth * innerHeight * 0.6 || e.closest("[data-vitrine]")) continue;
        const low = phone && !bar && r.bottom > H - 40 && r.width > innerWidth * 0.6 && r.height < 130;
        e.dataset.vitrine = low ? "bar" : phone ? "off" : "keep";
        if (low) bar = { x: r.x, y: H - r.bottom, w: r.width, h: r.height, r: Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.height / 2) };
      }
      return bar;
    },
    [format === "phone", height],
  );
  const tall = Math.min(long, Math.max(height, await page.evaluate(() => document.documentElement.scrollHeight)));
  await page.evaluate(() => scrollTo(0, 0));
  const facts = await page.evaluate(survey, tall);
  await dress(page, "[data-vitrine=off],[data-vitrine=bar]{visibility:hidden!important}");
  const shot = { w: width, h: tall, src: save(await page.screenshot({ fullPage: true, clip: { x: 0, y: 0, width, height: tall } })) };
  if (bar) {
    await dress(page, "[data-vitrine=bar]{visibility:visible!important;backdrop-filter:none!important}html *:not([data-vitrine=bar]):not([data-vitrine=bar] *){visibility:hidden!important}html,body{background:none!important}");
    const [x, y, w, h] = [Math.max(0, bar.x - 6), height - bar.y - bar.h - 12, Math.min(width, bar.w + 12), Math.min(bar.h + 12 + bar.y, bar.h + 18)];
    shot.bar = { ...bar, src: save(await page.screenshot({ clip: { x, y, width: w, height: h }, omitBackground: true })), at: [x, height - y - h, w, h] };
  }
  await undress(page);
  return { ...facts, ...shot };
}

// ---------- Sans guide ----------

/** Les écrans du menu : leurs adresses, une fois chacune, sans ce qui sort de l'appli. */
const menu = (page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll("nav a[href], aside a[href], [role=navigation] a[href]")].filter((a) => a.checkVisibility() && a.origin === location.origin);
    return [...new Set(shown.map((a) => a.pathname + a.search + (a.hash.startsWith("#/") ? a.hash : "")))];
  });
/**
 * Une démo dont personne n'a écrit le guide : on entre par le premier compte proposé, on ouvre chaque écran du menu, et l'on
 * garde les plus riches. Le plus dense, avec des couleurs et des colonnes, passe en premier : il fait le meilleur Excel.
 */
async function discover(browser, demo) {
  const base = `http://${demo.slug}.localhost:${demo.port}`;
  const context = await browser.newContext({ viewport: FORMATS.wide, locale: LOCALES.fr, timezoneId: "Europe/Paris", colorScheme: "dark", reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const enter = [{ goto: "/" }];
  await play(page, base, enter, "wide");
  for (let tries = 0; tries < 3 && (await menu(page)).length < 3; tries++) {
    // Les comptes de démonstration sont des boutons qui se présentent : le premier est le rôle principal.
    const name = await page.evaluate(() => {
      const all = [...document.querySelectorAll("button, [role=button]")].filter((b) => b.checkVisibility() && !b.disabled).map((b) => b.innerText.trim());
      const known = /google|microsoft|cookie|sans compte|without|mot de passe|password|sombre|dark|clair|light|^(fr|en|zh|中文)$/i;
      const button = all.find((t) => t.length > 24 && !known.test(t)) ?? all.find((t) => /connecter|entrer|sign in|log in|continuer/i.test(t)) ?? all.find((t) => t && !known.test(t));
      // Son nom : la première ligne qui en dit assez (avant, il y a parfois des initiales).
      return button?.split("\n").map((l) => l.trim()).find((l) => l.length > 3);
    });
    if (!name) break;
    enter.push({ click: name });
    await play(page, base, [{ click: name }], "wide");
  }
  const found = [];
  for (const goto of (await menu(page)).slice(0, 14)) {
    try {
      await play(page, base, [{ goto }], "wide");
      const { title, words, blocks, cols } = await page.evaluate(survey, FORMATS.wide.height);
      const wide = Math.max(0, ...cols.map((c) => c.length - 3));
      if (words.length > 25 && !found.some((f) => f.title === title)) found.push({ goto, title, score: Math.min(words.length, 160) + 4 * Math.min(blocks.length, 40) + 8 * Math.min(wide, 14) });
    } catch {
      // Une page qui ne vient pas n'est pas une page à montrer.
    }
  }
  await context.close();
  const best = [...found].sort((a, b) => b.score - a.score);
  if (!best.length) throw new Error("rien à montrer : écrire son guide");
  // La plus riche d'abord, puis les autres dans l'ordre du menu.
  const keep = best.slice(0, 6);
  const screens = [best[0], ...found.filter((f) => f !== best[0] && keep.includes(f))].map(({ goto }, i) => ({ id: `ecran-${i + 1}`, goto }));
  console.log(`  ${demo.slug} sans guide : ${enter.map((e) => e.click ?? e.goto).join(" → ")} ; ${screens.map((s) => s.goto).join(", ")}`);
  return { enter, screens };
}

// ---------- Une démo ----------

/** Une adresse, sans ce qui ne change pas d'écran : une ancre (mais « #/ » est un chemin), une barre à la fin. */
const address = (url) => url.replace(/#(?!\/).*$/, "").replace(/\/$/, "");

async function visit(browser, demo, lang, format) {
  const base = `http://${demo.slug}.localhost:${demo.port}`;
  const { width, height, scale } = FORMATS[format];
  const phone = format === "phone";
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone,
    locale: LOCALES[lang], timezoneId: "Europe/Paris", colorScheme: demo.scheme ?? "dark", reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const css = (from) => [from.css?.all, from.css?.[format]].filter(Boolean).join("\n");
  const shots = {};
  await play(page, base, demo.enter?.[lang] ?? demo.enter ?? [{ goto: "/" }], format);
  for (const screen of demo.screens) {
    if (screen.only && screen.only !== format) continue;
    try {
      // Un écran qu'on n'atteint qu'en touchant quelque chose dans un autre : on y repasse.
      const parent = demo.screens.find((s) => s.id === screen.from);
      for (const s of [parent, screen].filter(Boolean)) await play(page, base, s.steps ?? (s.goto ? [{ goto: s.goto, wait: s.wait }] : []), format);
      if (parent && screen.click) {
        const button = await target(page, screen.click);
        const box = await button.boundingBox();
        if (box && shots[parent.id]) shots[parent.id].doors.push({ ...box, to: screen.id });
        await button.click();
        await settle(page, screen.wait ?? 500);
      }
      shots[screen.id] = { ...(await shoot(page, format, css(demo) + css(screen))), url: address(page.url()), doors: [] };
      console.log(`  ${demo.slug} ${lang} ${format} ${screen.id} « ${shots[screen.id].title} » ${shots[screen.id].h}px, ${shots[screen.id].words.length} mots`);
    } catch (e) {
      console.error(`  ! ${demo.slug} ${lang} ${format} ${screen.id} : ${e.message.split("\n")[0]}`);
    }
  }
  await context.close();
  // Un lien vers un écran qu'on a aussi photographié devient une porte ; les autres ne mènent nulle part.
  return Object.fromEntries(
    Object.entries(shots).map(([id, { links, doors, url, ...shot }]) => {
      const spots = links.flatMap(({ href, pinned, text, x, y, w, h }) => {
        const to = Object.keys(shots).find((k) => k !== id && href && shots[k].url === address(href));
        if (!to) return [];
        // Dans la barre, on compte depuis le bas.
        return shot.bar && pinned ? [{ x, y: height - y - h, w, h, to, text, pinned: true }] : [{ x, y, w, h, to, text }];
      });
      return [id, { ...shot, spots: [...spots, ...doors.map(({ x, y, width: w, height: h, to }) => ({ x, y, w, h, to, text: "", deep: true }))] }];
    }),
  );
}

/** Ce que le film enchaîne : la même chose partout, ou un chemin par format. */
function path(demo, screens) {
  const all = Array.isArray(demo.path) ? { phone: demo.path, wide: demo.path } : (demo.path ?? {});
  return Object.fromEntries(
    Object.keys(FORMATS).map((format) => {
      const there = screens.filter((s) => s[format]).map((s) => s.id);
      return [format, (all[format] ?? there.slice(0, 3)).filter((id) => there.includes(id))];
    }),
  );
}

// ---------- Toutes ----------

const { demos: shown } = await (await fetch(PORTAL)).json();
const asked = process.argv.slice(2);
const list = asked.length ? asked : shown.map((d) => d.slug);
const demos = await Promise.all(
  list.map(async (slug) => {
    const guide = JSON.parse(await fs.readFile(join(here, "demos", `${slug}.json`), "utf8").catch(() => "{}"));
    const card = shown.find((d) => d.slug === slug);
    return { slug, ...guide, trade: guide.trade ?? card?.industry ?? { fr: slug, en: slug, zh: slug }, ...inside(slug, guide.service) };
  }),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux-arm64/chrome-headless-shell"),
  args: [
    // « .localhost » compte comme une adresse sûre : les cookies de connexion y passent sans certificat.
    `--host-resolver-rules=${demos.map((d) => `MAP ${d.slug}.localhost ${d.ip}`).join(", ")}`,
    "--force-color-profile=srgb",
    // Une carte 3D se dessine sans carte graphique, mais lentement : seulement pour les démos qui en ont une.
    ...(demos.some((d) => d.webgl) ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--disable-3d-apis"]),
  ],
});
await fs.mkdir(join(OUT, "img"), { recursive: true });
for (const demo of demos) {
  if (!demo.screens) Object.assign(demo, await discover(browser, demo));
  for (const lang of demo.languages ?? ["fr"]) {
    const [phone, wide] = await Promise.all(Object.keys(FORMATS).map((format) => (process.env.FORMAT && process.env.FORMAT !== format ? {} : visit(browser, demo, lang, format))));
    const views = { phone, wide };
    const screens = demo.screens.map(({ id, title }) => ({ id, title: title?.[lang] ?? title?.fr ?? (views.wide?.[id] ?? views.phone?.[id])?.title, phone: views.phone?.[id], wide: views.wide?.[id] })).filter((s) => s.title);
    for (const s of screens) for (const f of Object.keys(FORMATS)) delete s[f]?.title;
    await fs.mkdir(join(OUT, demo.slug), { recursive: true });
    await fs.writeFile(join(OUT, demo.slug, `${lang}.json`), JSON.stringify({ slug: demo.slug, trade: demo.trade, path: path(demo, screens), screens }));
  }
}
await browser.close();
await Promise.all(encoding);

// La liste, dans l'ordre du portail : les démos qu'il montre, et dont on a les photos.
const cards = await Promise.all(
  shown.map(async ({ slug, name, summary, industry }) => {
    const guide = JSON.parse(await fs.readFile(join(here, "demos", `${slug}.json`), "utf8").catch(() => "{}"));
    const languages = (await fs.readdir(join(OUT, slug)).catch(() => [])).map((f) => f.replace(".json", ""));
    return { slug, trade: guide.trade ?? industry, name, summary, languages: ["fr", "en", "zh"].filter((l) => languages.includes(l)) };
  }),
);
await fs.writeFile(join(OUT, "index.json"), JSON.stringify({ demos: cards.filter((c) => c.languages.length) }, null, 1));
// Les photos dont plus personne ne se sert s'en vont.
const used = new Set();
for (const entry of await fs.readdir(OUT, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "img") continue;
  for (const file of await fs.readdir(join(OUT, entry.name)))
    for (const s of JSON.parse(await fs.readFile(join(OUT, entry.name, file), "utf8")).screens)
      for (const shot of [s.phone, s.wide]) for (const { src } of [shot, shot?.bar].filter(Boolean)) used.add(src);
}
for (const file of await fs.readdir(join(OUT, "img"))) if (!used.has(file.split(".")[0])) await fs.rm(join(OUT, "img", file));
