#!/usr/bin/env node
/**
 * Le robot de la vitrine. Il ouvre chaque démo depuis l'intérieur du serveur, s'en sert un moment, et en tourne un film : une
 * dizaine de secondes, au format téléphone et au format ordinateur (film.mjs). Sur la première image, il note ce qui est écrit
 * et où (survey.js) : le site en tire l'Excel d'avant. Personne n'entre jamais dans la vraie démo.
 *
 *   node vitrine/robot.mjs                 les démos du portail marquées « devmaster.ai »
 *   node vitrine/robot.mjs escale nuvaxo   celles-là seulement
 *   --due      seulement celles qui ont changé, ou dont le film a une semaine
 *   --new      seulement celles qui n'ont encore jamais été filmées
 *   --anyway   même au moindre doute (voir plus bas), une fois qu'on a regardé
 *
 * Une démo peut avoir un guide, demos/<nom>.json : par où entrer, où commence le film, ce qu'on y fait, quoi retirer pour
 * simplifier. Sans guide, le robot se débrouille : il entre par le premier compte, et ouvre les écrans les plus riches du menu.
 * OUT : où ranger les films (public/vitrine). EFFORT=0 : vite fait, quinze images par seconde, pour régler un guide.
 * FORMAT=phone ou wide : un seul. LANGUE=fr : une seule.
 *
 * Il regarde, il n'écrit jamais dans une démo : pendant le tournage, tout ce qui le ferait reste en suspens. Au moindre doute
 * (page d'erreur, bouton disparu, moitié des mots envolée), une démo garde son film d'avant, et le robot finit en erreur : c'est
 * ce qui prévient l'équipe.
 */
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { FORMATS as NAMES, files } from "./files.mjs";
import { open } from "./door.mjs";
import { Film, FPS, free } from "./film.mjs";
import { survey } from "./survey.js";

const here = import.meta.dirname;
const OUT = resolve(process.env.OUT ?? join(here, "../public/vitrine"));
/** Vite fait pendant qu'on règle un guide, soigné la nuit. */
const EFFORT = Number(process.env.EFFORT ?? 5);
/** Une image tournée sur combien. */
const STRIDE = EFFORT ? 1 : 4;
const PORTAL = "https://portal.devmaster.ai/api/showcase";
/** La fenêtre du site, au téléphone et sur ordinateur : mêmes proportions que dans src/styles/window.css. */
const FORMATS = {
  phone: { width: 376, height: 450, scale: 3, touch: true },
  wide: { width: 1152, height: 720, scale: 2, touch: false },
};
const LOCALES = { fr: "fr-FR", en: "en-GB", zh: "zh-CN" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Trouver la démo ----------

// Un incident tient en une ligne : ce que contient une erreur ne regarde pas le journal.
for (const type of ["uncaughtException", "unhandledRejection"])
  process.on(type, (e) => {
    console.error(`! robot : il s'arrête, ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`);
    process.exit(1);
  });
/**
 * Les conteneurs en marche, et d'eux seulement ce qu'il nous faut : jamais leurs réglages, où sont les clés. L'un d'eux peut
 * disparaître entre les deux questions : on lit les autres.
 */
function running() {
  const ids = spawnSync("docker", ["ps", "-q"], { encoding: "utf8" }).stdout.trim().split("\n");
  const facts = '{"image":{{json .Image}},"labels":{{json .Config.Labels}},"nets":{{json .NetworkSettings.Networks}}}';
  const seen = spawnSync("docker", ["inspect", "--format", facts, ...ids], { encoding: "utf8", maxBuffer: 1 << 26 });
  return seen.stdout.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
}
/** Où est une démo sur le réseau privé, et la version de son app. */
function inside(slug, service) {
  const own = running().filter((c) => Object.entries(c.labels).some(([k, v]) => /^traefik\.http\.routers\..*\.rule$/.test(k) && v.includes(`Host(\`${slug}.demo.devmaster.ai\`)`)));
  const c = own.find((c) => c.labels["com.docker.compose.service"] === (service ?? "web")) ?? own[0];
  if (!c?.nets.demos) throw new Error(`aucun conteneur pour ${slug}`);
  const port = Object.entries(c.labels).find(([k]) => k.endsWith(".loadbalancer.server.port"))?.[1] ?? "3000";
  return { ip: c.nets.demos.IPAddress, port, app: c.image };
}

// ---------- Se servir de la page ----------

/** Ce que la page est encore en train d'aller chercher. */
function follow(page) {
  page.pending = new Map();
  page.on("request", (r) => {
    // On change de page : ce que demandait l'ancienne n'arrivera plus.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) page.pending.clear();
    // Ce qui écrit reste en suspens : on ne l'attend pas.
    if (r.method() === "GET" && /^(document|script|stylesheet|image|font|fetch|xhr)$/.test(r.resourceType())) page.pending.set(r, { since: Date.now(), answered: false });
  });
  page.on("response", (r) => {
    const asked = page.pending.get(r.request());
    // Elle a commencé à répondre : c'est depuis cet instant qu'on lui laisse le temps de finir.
    if (asked) Object.assign(asked, { since: Date.now(), answered: true });
  });
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (r) => page.pending.delete(r));
}
/**
 * La page a fini d'arriver : elle n'attend plus rien (une réponse qui n'en finit pas est une liaison ouverte : tant pis pour
 * elle), plus de silhouettes grises, et ce qui est écrit ne change plus.
 */
async function settle(page, ms = 300) {
  let last = "";
  for (let calm = 0, tries = 0; calm < 3 && tries < 120; tries++) {
    await wait(200);
    const waits = [...page.pending.values()].some(({ since, answered }) => Date.now() - since < (answered ? 4000 : 20_000));
    const now = waits
      ? ""
      : await page
          .evaluate(() => {
            const grey = [...document.querySelectorAll("[class*=skeleton], [class*=shimmer], [class*=pulse], [class*=loading], [aria-busy=true]")].some((e) => e.checkVisibility() && e.getBoundingClientRect().height > 8);
            return grey ? "" : `${location.href} ${document.body.innerText.length}`;
          })
          .catch(() => "");
    calm = now && now === last ? calm + 1 : 0;
    last = now;
  }
  await page.evaluate(() => document.fonts.ready.then(() => {})).catch(() => {});
  await wait(ms);
}
/** Le premier qu'on voit en entier et qu'on peut toucher ; à défaut, le premier qu'on peut toucher ; à défaut, le premier. */
const best = (all, touchable) => {
  const free = window.vitrine?.[touchable] ?? (() => false);
  const whole = (e) => {
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 24;
  };
  const i = all.findIndex((e) => whole(e) && free(e));
  return Math.max(0, i >= 0 ? i : all.findIndex(free));
};
/**
 * « Messages » : le bouton, le lien ou l'onglet qui porte ce mot. « css=… » : un sélecteur. Une liste : le premier qui existe.
 * Dans un guide, viser une place (« la première réservation ») plutôt qu'un nom : les noms des démos changent avec les jours.
 */
async function target(page, name) {
  for (const one of [name].flat()) {
    const ways = one.startsWith("css=") ? [page.locator(one.slice(4))] : [...["button", "link", "tab", "option", "menuitem"].map((role) => page.getByRole(role, { name: one })), page.getByText(one)];
    for (const way of ways) {
      const seen = way.filter({ visible: true });
      if (await seen.count()) return seen.nth(await seen.evaluateAll(best, "free"));
    }
  }
}
async function play(page, base, steps, format) {
  for (const step of steps) {
    if (step.only && step.only !== format) continue;
    try {
      await act(page, base, step);
    } catch (e) {
      if (!step.maybe) throw e;
    }
    await settle(page, step.wait);
  }
}
async function act(page, base, step) {
  if (step.goto) {
    const answer = await page.goto(base + step.goto, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (answer && answer.status() >= 400) throw new Error(`${step.goto} répond ${answer.status()}`);
  }
  if (step.click) {
    let button;
    for (const end = Date.now() + (step.maybe ? 4000 : 15_000); !(button = await target(page, step.click)); await wait(150)) if (Date.now() > end) throw new Error(`introuvable : ${step.click}`);
    await button.click({ timeout: step.maybe ? 4000 : 15_000 });
  }
  if (step.fill) for (const [where, what] of Object.entries(step.fill)) await page.locator(where).first().fill(what);
  if (step.press) await page.keyboard.press(step.press);
  if (step.scroll) await page.evaluate(([where, x, y]) => document.querySelector(where)?.scrollBy(x, y), step.scroll);
  if (step.drag) {
    const [x, y, X, Y] = step.drag;
    const button = step.button ? { button: step.button } : undefined;
    await page.mouse.move(x, y);
    await page.mouse.down(button);
    await page.mouse.move(X, Y, { steps: 12 });
    await page.mouse.up(button);
  }
}
/**
 * Pour toutes les pages de la démo, dès qu'elles s'ouvrent : ce que le guide cache, et ce qu'on tait. « Démo : données fictives,
 * remises à zéro chaque nuit » : c'est vrai, mais ce n'est pas l'appli.
 */
const dress = ({ css, quiet }, free) => {
  window.vitrine = { free };
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const hush = (root) => {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = root.nodeType === 3 ? root : walk.nextNode(); t; t = root.nodeType === 3 ? null : walk.nextNode()) {
      const text = t.nodeValue.trim();
      let e = t.parentElement;
      if (!text || !e || /^(SCRIPT|STYLE)$/.test(e.tagName)) continue;
      if (quiet.some((word) => text.toLowerCase().includes(word.toLowerCase()))) {
        while (getComputedStyle(e).display === "inline" && e.parentElement) e = e.parentElement;
        e.dataset.vitrine = "gone";
      } else if (/^(?:(?:démo|demo|démonstration|demonstration)\b|演示)/i.test(text)) {
        const low = (p) => p && p !== document.body && p.getBoundingClientRect().height < 64 && !p.querySelector("nav, h1");
        while (low(e.parentElement)) e = e.parentElement;
        if (low(e)) e.dataset.vitrine = "gone";
      }
    }
  };
  const wear = () => {
    if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  };
  wear();
  new MutationObserver((changes) => {
    wear();
    for (const c of changes) for (const n of c.type === "characterData" ? [c.target] : c.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) hush(n);
  }).observe(document, { subtree: true, childList: true, characterData: true });
};
/** Ni barre de défilement, ni curseur de texte qui clignote au rythme du serveur, ni défilement animé hors de notre temps. */
const PLAIN = "html{scrollbar-width:none!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none!important}*{caret-color:transparent!important;scroll-behavior:auto!important}nextjs-portal,[data-vitrine=gone]{display:none!important}";

// ---------- Garder ce qu'on a filmé ----------

/** Les premières images s'encodent pendant que le tournage continue. Leur nom est leur empreinte. */
const encoding = new Map();
function save(png) {
  const name = createHash("sha256").update(png).digest("hex").slice(0, 12);
  if (encoding.has(name)) return name;
  const file = join(OUT, "img", name);
  const write = async (type, image) => {
    if (await fs.access(`${file}.${type}`).then(() => true, () => false)) return;
    // À côté d'abord : une image n'existe jamais à moitié.
    await image.toFile(`${file}.${type}.part`);
    await fs.rename(`${file}.${type}.part`, `${file}.${type}`);
  };
  const work = async () => {
    await write("avif", sharp(png).avif({ quality: 60, effort: EFFORT, chromaSubsampling: "4:4:4" }));
    await write("webp", sharp(png).webp({ quality: 82, smartSubsample: true, effort: 4 }));
  };
  encoding.set(name, work().catch((e) => e));
  return name;
}
/** Toutes écrites, ou la raison pour laquelle l'une d'elles ne l'est pas. */
async function saved() {
  const error = (await Promise.all(encoding.values())).find(Boolean);
  encoding.clear();
  if (error) throw error;
}
/**
 * Le montage : les images arrivent une à une, la vidéo s'encode à mesure. H.264, que tous les téléphones lisent ; les couleurs
 * d'une photo (sRGB), pour que rien ne change quand la vidéo prend la place de la première image.
 */
function montage(stride) {
  const part = join(OUT, "img", `${process.pid}-${Math.random().toString(36).slice(2)}.mp4.part`);
  const rate = FPS / stride;
  const color = "-color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -color_range tv".split(" ");
  const run = spawn(ffmpeg.path, ["-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(rate), "-i", "-", "-vf", "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p", "-c:v", "libx264", "-preset", EFFORT ? "medium" : "veryfast", "-tune", "animation", "-crf", "23", "-profile:v", "high", "-g", String(2 * rate), ...color, "-movflags", "+faststart", "-an", "-f", "mp4", part], { stdio: ["pipe", "ignore", "pipe"] });
  let said = "";
  run.stderr.on("data", (d) => (said += d));
  run.stdin.on("error", () => {});
  const over = new Promise((done, fail) => run.on("error", fail).on("close", (code) => (code ? fail(new Error(`ffmpeg : ${said.trim().split("\n").at(-1)}`)) : done())));
  over.catch(() => {});
  return {
    write: (image) => (run.stdin.write(image) ? undefined : Promise.race([new Promise((r) => run.stdin.once("drain", r)), over])),
    /** Son nom, une fois monté. */
    async end() {
      run.stdin.end();
      await over;
      const name = createHash("sha256").update(await fs.readFile(part)).digest("hex").slice(0, 12);
      await fs.rename(part, join(OUT, "img", `${name}.mp4`));
      return name;
    },
    async cancel() {
      // Il attend l'image suivante : un simple « arrête-toi », il ne l'entendrait pas.
      run.kill("SIGKILL");
      await over.catch(() => {});
      await fs.rm(part, { force: true });
    },
  };
}

// ---------- Sans guide ----------

/** Les écrans du menu : leurs adresses, une fois chacune, sans ce qui sort de l'appli ; et le nom que leur donne le menu. */
const menu = (page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll("nav a[href], aside a[href], [role=navigation] a[href]")].filter((a) => a.checkVisibility() && a.origin === location.origin);
    const text = (a) => (a.innerText || a.ariaLabel || a.title || "").replace(/\s+/g, " ").replace(/^\d+\+?\s|\s*\d+\+?$/g, "").trim();
    return [...new Map(shown.map((a) => [a.pathname + a.search + (a.hash.startsWith("#/") ? a.hash : ""), text(a)]))];
  });
/** « Négoce et représentation commerciale » : « Négoce ». Le secteur d'une fiche du portail, tel qu'il tient dans la rangée des métiers. */
const short = (sector) => Object.fromEntries(Object.entries(sector).filter(([, t]) => t).map(([lang, t]) => [lang, t.split(/,|\s(?:et|and|&|–|-)\s|[(/、]|(?<=\p{Script=Han}{2})[与和及]/u)[0].trim()]));
/**
 * Une démo dont personne n'a écrit le guide : on entre par le premier compte proposé, on ouvre chaque écran du menu, et l'on
 * garde les plus riches. Le plus dense, avec des couleurs et des colonnes, ouvre le film : il fait le meilleur Excel.
 */
async function discover(browser, demo) {
  const base = `https://${demo.host}`;
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: FORMATS.wide, locale: LOCALES.fr, timezoneId: "Europe/Paris", colorScheme: "dark", reducedMotion: "reduce" });
  const page = await context.newPage();
  follow(page);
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
  const screens = (await menu(page)).slice(0, 14);
  const [start, film, titles] = [{}, {}, {}];
  // Le plus riche sur un grand écran ne l'est pas toujours au téléphone : on choisit pour chacun.
  for (const format of NAMES) {
    await page.setViewportSize(FORMATS[format]);
    const found = [];
    for (const [goto, name] of screens) {
      try {
        await play(page, base, [{ goto }], format);
        const { title, words, blocks, cols } = await page.evaluate(survey, FORMATS[format].height);
        // Ce qui irait dans un tableur : ni les menus, ni les boutons.
        const data = words.filter((w) => w[7] === 0).length;
        const wide = Math.max(0, ...cols.map((c) => c.length - 3));
        if (data > 12 && !found.some((f) => f.title === title)) found.push({ goto, name, title, score: Math.min(data, 160) + 4 * Math.min(blocks.length, 40) + 8 * Math.min(wide, 14) });
      } catch {
        // Une page qui ne vient pas n'est pas une page à montrer.
      }
    }
    const [first, ...others] = found.sort((a, b) => b.score - a.score);
    if (!first) throw new Error("rien à montrer : écrire son guide");
    start[format] = first.goto;
    // Le nom de l'écran dans le menu fait un bon nom de fichier ; son titre est parfois une phrase entière.
    titles[format] = first.name.length > 1 && first.name.length < 26 ? first.name : first.title;
    // On regarde le premier, on y descend un peu ; puis les deux suivants, ouverts depuis le menu quand on le voit.
    film[format] = [{ hold: 700 }, { y: 320 }, ...others.slice(0, 2).flatMap(({ goto }) => [{ go: goto, tap: `css=nav a[href="${goto}"], aside a[href="${goto}"]`, hold: 700 }, { y: 320 }])];
    console.log(`  ${demo.slug} sans guide, ${format} : ${enter.map((e) => e.click ?? e.goto).join(" → ")} ; ${[first, ...others.slice(0, 2)].map((s) => s.goto).join(", ")}`);
  }
  await context.close();
  return { enter, start, film, title: { fr: titles.wide.slice(0, 40) } };
}

// ---------- Une démo ----------

/** Une page qui s'excuse. Certaines répondent pourtant 200. */
const SORRY = /introuvable|not found|n[’']existe (?:pas|plus)|(?:une|cette) erreur|erreur \d|server error|something went wrong|不存在|未找到|出错/i;
/** Des idéogrammes plein l'écran. Le choix de la langue peut rater sans rien dire : un film chinois s'est retrouvé sur la page française. */
const chinese = (words) => words.filter(([t]) => /\p{Script=Han}/u.test(t)).length > 0.15 * words.length;
const poor = (shot, lang) => {
  if (shot.words.map(([t]) => t).join("").length < 40) return "rien à lire";
  if (shot.missing) return "une image n'est pas arrivée";
  if (SORRY.test(shot.title)) return `une page d'erreur (« ${shot.title} »)`;
  if (chinese(shot.words) !== (lang === "zh")) return "l'écran n'est pas dans la bonne langue";
};

/** Ce qu'un guide dit pour ce format, ou pour les deux ; pour cette langue, ou pour toutes. */
const placed = (what, format) => (what?.phone || what?.wide ? what[format] : what);
const spoken = (what, lang) => (what?.fr || what?.en || what?.zh ? (what[lang] ?? what.fr ?? what.en) : what);

/** Tourne le film d'une démo, dans une langue et un format. */
/** Ce que la mise en scène d'un guide reconnaît sur l'écran : ses sélecteurs qui y désignent quelque chose. */
const staged = (css) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const parts = [...sheet.cssRules].flatMap(({ selectorText: text = "" }) => {
    const cuts = [];
    let [deep, quoted, from] = [0, false, 0];
    for (let i = 0; i <= text.length; i++) {
      if (text[i] === '"') quoted = !quoted;
      else if (quoted) continue;
      else if (text[i] === "(" || text[i] === "[") deep++;
      else if (text[i] === ")" || text[i] === "]") deep--;
      else if (i === text.length || (text[i] === "," && !deep)) [cuts[cuts.length], from] = [text.slice(from, i).trim(), i + 1];
    }
    return cuts;
  });
  return parts.filter((one) => {
    try {
      return !!one && !!document.querySelector(one.replace(/::[\w-]+|:(hover|active)/g, ""));
    } catch {
      return false;
    }
  });
};

async function shoot(browser, demo, lang, format) {
  const base = `https://${demo.host}`;
  const { width, height, scale, touch } = FORMATS[format];
  const context = await browser.newContext({
    ignoreHTTPSErrors: true, viewport: { width, height }, deviceScaleFactor: scale, isMobile: touch, hasTouch: touch,
    locale: LOCALES[lang], timezoneId: "Europe/Paris", colorScheme: demo.scheme ?? "dark", reducedMotion: "no-preference",
  });
  // Une carte 3D sous du verre dépoli se redessine en dix secondes au lieu de deux.
  const css = [PLAIN, demo.webgl && "*,*::before,*::after{backdrop-filter:none!important}", demo.css?.all, demo.css?.[format]].filter(Boolean).join("\n");
  await context.addInitScript({ content: `(${dress})(${JSON.stringify({ css, quiet: demo.quiet ?? [] })}, ${free})` });
  const page = await context.newPage();
  follow(page);
  page.setDefaultTimeout(15_000);
  // Une carte 3D se dessine sans carte graphique : trente images par seconde lui suffisent.
  const stride = demo.webgl ? 2 * STRIDE : STRIDE;
  const reel = montage(stride);
  try {
    await play(page, base, spoken(demo.enter, lang) ?? [{ goto: "/" }], format);
    // À partir d'ici, on regarde : ce qui écrirait dans la démo attend, sans réponse. `reads` : ce qui ne fait que lire.
    const reads = (demo.reads ?? []).map((r) => new RegExp(r));
    const held = new Set();
    await page.route("**/*", (route) => {
      const r = route.request();
      if (/^(GET|HEAD|OPTIONS)$/.test(r.method()) || reads.some((x) => x.test(r.url()))) return route.continue();
      held.add(`${r.method()} ${new URL(r.url()).pathname}`);
    });
    await page.clock.install({ time: Date.now() });
    const start = placed(spoken(demo.start, lang), format);
    await play(page, base, typeof start === "string" ? [{ goto: start }] : start, format);
    // La souris est restée sur le dernier bouton : ce qu'elle survole change d'allure.
    if (!touch) await page.mouse.move(width * 0.62, height * 0.78);
    await settle(page, 900);

    const seen = new Set();
    const hits = new Set();
    const scene = [demo.css?.all, demo.css?.[format]].filter(Boolean).join("\n");
    const film = new Film(page, {
      width, height, scale, touch, stride, alive: demo.webgl, write: reel.write, find: (name) => target(page, name),
      check: async () => {
        const now = await page.evaluate(survey, height);
        if (SORRY.test(now.title)) throw new Error(`une page d'erreur (« ${now.title} »)`);
        for (const w of vocabulary(now.words.map(([t]) => t).join(" "))) seen.add(w);
        for (const one of await page.evaluate(staged, scene)) hits.add(one);
      },
    });
    await film.open();
    const { links, headed, missing, ...facts } = await page.evaluate(survey, height);
    const doubt = poor({ ...facts, missing }, lang);
    if (doubt) throw new Error(doubt);
    await film.check();
    const src = save(Buffer.from(await film.picture("png"), "base64"));
    const steps = placed(demo.film, format).map((step) => (step.type ? { ...step, type: spoken(step.type, lang) } : step));
    // Un film qui n'en finit pas ne bloque pas les autres.
    const late = new Promise((_, no) => setTimeout(() => no(new Error("trop long à tourner")), 45 * 60_000).unref());
    const track = await Promise.race([film.play(steps), late]);
    await film.check();
    const shot = { w: width, h: height, src, film: await reel.end(), ...facts, ...track };
    console.log(`  ${demo.slug} ${lang} ${format} « ${shot.title} » ${track.length} s${held.size ? ` ; en suspens : ${[...held].join(", ")}` : ""}`);
    return { shot, seen: [...seen], hits: [...hits] };
  } catch (e) {
    await reel.cancel();
    if (process.env.ERREUR) await page.screenshot({ path: process.env.ERREUR }).catch(() => {});
    throw new Error(`${lang} ${format} : ${e.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
}

/**
 * Le film d'une démo dans une langue, aux deux formats. Un raté, et on recommence une fois, dans un autre navigateur : la nuit,
 * des démos redémarrent, et le réseau du serveur sursaute.
 */
async function capture(demo, lang) {
  const formats = NAMES.filter((f) => (process.env.FORMAT ?? f) === f);
  const done = {};
  for (let tries = 2; ; ) {
    const left = formats.filter((f) => !done[f]);
    const takes = await browse(demo, lang, (browser) => Promise.allSettled(left.map((format) => shoot(browser, demo, lang, format))));
    takes.forEach((t, i) => t.status === "fulfilled" && (done[left[i]] = t.value));
    const lost = takes.find((t) => t.status === "rejected")?.reason;
    if (!lost) break;
    if (!--tries) throw lost;
    console.log(`  ${demo.slug} ${lost.message} ; on recommence`);
  }
  const takes = formats.map((f) => done[f]);
  const shots = Object.fromEntries(formats.map((f) => [f, done[f].shot]));
  const { title, tabs } = shots.wide ?? shots.phone;
  for (const f of formats) for (const key of ["title", "tabs"]) delete shots[f][key];
  const seen = [...new Set(takes.flatMap((t) => t.seen))];
  return { sheet: { slug: demo.slug, trade: demo.trade, idea: demo.idea, calls: demo.calls, title: spoken(demo.title, lang) ?? title, tabs: spoken(demo.tabs, lang) ?? tabs, guide: demo.guide, version: demo.version, ...shots }, seen, stage: Object.fromEntries(formats.map((f) => [f, done[f].hits])) };
}
/** Les mots d'un texte, sans les nombres ni les pluriels. */
const vocabulary = (text) => text.toLowerCase().split(/[^\p{L}]+/u).map((w) => w.replace(/[sx]$/, "")).filter((w) => w.length > 2);
/** Les mois et les jours : ils changent tout seuls. */
const calendar = (lang) => ["long", "short"].flatMap((style) => Array.from({ length: 366 }, (_, day) => new Date(2026, 0, 1 + day).toLocaleDateString(lang, { month: style, weekday: style })));
/**
 * Ce qui a fondu depuis la dernière fois (avec le même guide : la moitié des mots). Et, chez une démo qui ne se remet pas à zéro
 * chaque nuit (`still`), les mots nouveaux, sans nouvelle version : un visiteur est passé par là, et cela ne doit pas finir sur
 * la page.
 */
function doubts(demo, lang, { sheet, seen, stage }, before, known) {
  const found = [];
  for (const f of NAMES) {
    const old = before?.guide === demo.guide ? before[f] : undefined;
    if (sheet[f] && old?.words.length >= 20 && sheet[f].words.length < old.words.length / 2) found.push(`${lang} ${f} : le premier écran passe de ${old.words.length} à ${sheet[f].words.length} mots`);
  }
  // Avec le même guide, sa mise en scène ne s'accroche plus : l'app a changé d'allure, et le film en sortirait abîmé.
  for (const f of NAMES) {
    const usual = (before?.guide === demo.guide && stage[f] && known?.stage?.[f]) || [];
    const lost = usual.filter((one) => !stage[f].includes(one));
    if (lost.length > Math.max(2, usual.length / 10)) found.push(`${lang} ${f} : l'app a changé, ${lost.length} réglages du guide sur ${usual.length} n'y trouvent plus rien (« ${lost[0].slice(0, 60)} »…)`);
  }
  if (demo.still && known?.version === demo.version) {
    const usual = new Set([...known.words, ...vocabulary(calendar(lang).join(" "))]);
    const fresh = seen.filter((w) => !usual.has(w));
    if (fresh.length) found.push(`${lang} : ${NEWS} (« ${fresh.slice(0, 3).join(" », « ")} »)`);
  }
  return found;
}

// ---------- Toutes ----------

const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
const asked = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const read = (file, otherwise) => fs.readFile(file, "utf8").then(JSON.parse).catch(() => otherwise);
const { demos: shown } = await (await fetch(PORTAL, { signal: AbortSignal.timeout(20_000) })).json();
const { STATE, READY } = await import("./send.mjs");
/** Ce qui est déjà au portail : quelle version, et depuis quand ; ce qui attend de partir. */
const sent = await read(STATE, {});
const ready = await read(join(OUT, READY), {});
const DAY = 864e5;
const NEWS = "dit du nouveau";
/** Les mots déjà lus dans chaque démo, et ce que son guide y reconnaissait : cela reste ici, sur le serveur. */
const known = await read(join(OUT, "mots.json"), {});
/** Le robot fait partie de la version : corrigé, il refait tout. */
const self = createHash("sha256");
for (const file of ["robot.mjs", "door.mjs", "film.mjs", "survey.js"]) self.update(await fs.readFile(join(here, file)));
const own = self.digest("hex");

/** Où elle est, et sa version : celle de l'app, du guide et du robot. */
function locate(demo) {
  Object.assign(demo, inside(demo.slug, demo.service));
  demo.version = createHash("sha256").update(demo.app + demo.guide + own).digest("hex").slice(0, 12);
}

const failed = [];
const demos = [];
for (const slug of asked.length ? asked : shown.map((d) => d.slug)) {
  try {
    const text = await fs.readFile(join(here, "demos", `${slug}.json`), "utf8").catch(() => "{}");
    const card = shown.find((d) => d.slug === slug);
    const guide = createHash("sha256").update(text).digest("hex").slice(0, 12);
    const demo = { slug, host: `${slug}.demo.devmaster.ai`, ...JSON.parse(text), guide };
    demo.trade ??= card?.industry ? short(card.industry) : { fr: slug, en: slug, zh: slug };
    locate(demo);
    // Une semaine au plus : les plannings des démos commencent aujourd'hui, leurs films ne doivent pas vieillir.
    const fresh = sent[slug]?.version === demo.version && Date.now() - sent[slug].at < 7 * DAY - 36e5;
    if ((flags.includes("--due") && fresh) || (flags.includes("--new") && card?.photos)) console.log(`  ${slug} : rien de neuf`);
    else demos.push(demo);
  } catch (e) {
    failed.push(slug);
    console.error(`! ${slug} : ${e.message.split("\n")[0]}`);
  }
}
/** Un navigateur par démo et par langue : ce qui coince ici ne gêne pas ailleurs, et un champ de date s'écrit comme là-bas. */
const launch = (demo, lang, door) =>
  chromium.launch({
    env: { ...process.env, LANGUAGE: LOCALES[lang].replace("-", "_") },
    args: [
      `--host-resolver-rules=MAP ${demo.host}:443 127.0.0.1:${door.port}`,
      "--force-color-profile=srgb",
      // Les lettres à leur vraie place, comme sur un Mac ou un iPhone : sinon, elles s'alignent sur les pixels et s'écartent.
      "--font-render-hinting=none",
      // Une carte 3D se dessine sans carte graphique, mais lentement : seulement pour une démo qui en a une.
      ...(demo.webgl ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--disable-3d-apis"]),
    ],
  });
await fs.mkdir(join(OUT, "img"), { recursive: true });
/** Le temps d'un navigateur. */
async function browse(demo, lang, go) {
  const door = await open(demo.host, demo);
  const browser = await launch(demo, lang, door);
  try {
    return await go(browser);
  } finally {
    await browser.close();
    door.close();
  }
}
await fs.chmod(ffmpeg.path, 0o755);
for (const demo of demos) {
  try {
    // Le temps d'arriver à elle, elle a pu redémarrer ailleurs, ou être mise à jour.
    locate(demo);
    if (!demo.film) Object.assign(demo, await browse(demo, "fr", (browser) => discover(browser, demo)));
    const takes = {};
    const doubt = [];
    for (const lang of (demo.languages ?? ["fr"]).filter((l) => (process.env.LANGUE ?? l) === l)) {
      takes[lang] = await capture(demo, lang);
      doubt.push(...doubts(demo, lang, takes[lang], await read(join(OUT, demo.slug, `${lang}.json`)), known[demo.slug]?.[lang]));
    }
    await saved();
    // Un film un peu ancien vaut mieux qu'une démo amputée ; au bout de trois semaines, on prend ce qu'il y a.
    const wise = (sent[demo.slug] && Date.now() - sent[demo.slug].at < 21 * DAY) || doubt.some((d) => d.includes(NEWS));
    if (doubt.length && wise && !flags.includes("--anyway")) throw new Error(doubt.join(" ; "));
    if (doubt.length) {
      failed.push(demo.slug);
      console.error(`! ${demo.slug}, filmée quand même : ${doubt.join(" ; ")}`);
    }
    await fs.rm(join(OUT, demo.slug), { recursive: true, force: true });
    await fs.mkdir(join(OUT, demo.slug), { recursive: true });
    for (const [lang, { sheet, seen, stage }] of Object.entries(takes)) {
      await fs.writeFile(join(OUT, demo.slug, `${lang}.json`), JSON.stringify(sheet));
      (known[demo.slug] ??= {})[lang] = { version: demo.version, words: seen, stage };
    }
    await fs.writeFile(join(OUT, "mots.json"), JSON.stringify(known));
    // Filmée en pleine journée, elle sera refaite la nuit, sur une démo remise à zéro.
    ready[demo.slug] = flags.includes("--due") ? demo.version : "en journée";
    await fs.writeFile(join(OUT, READY), JSON.stringify(ready));
  } catch (e) {
    failed.push(demo.slug);
    console.error(`! ${demo.slug} garde son film d'avant : ${e.message.split("\n")[0]}`);
    await saved().catch(() => {});
  }
}

// La liste, dans l'ordre du portail : les démos qu'il montre, et dont on a le film ; les autres s'en vont.
const words = ({ trade, idea, calls }, industry) => ({ trade: trade ?? industry, idea, calls });
const cards = [];
for (const { slug, name, summary, industry } of shown) {
  const languages = (await fs.readdir(join(OUT, slug)).catch(() => [])).map((f) => f.replace(".json", ""));
  if (languages.length) cards.push({ slug, ...words(await read(join(here, "demos", `${slug}.json`), {}), industry), name, summary, languages: ["fr", "en", "zh"].filter((l) => languages.includes(l)) });
}
await fs.writeFile(join(OUT, "index.json"), JSON.stringify({ demos: cards }, null, 1));
const used = new Set();
for (const entry of await fs.readdir(OUT, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "img") continue;
  if (!asked.length && !shown.some((d) => d.slug === entry.name)) {
    await fs.rm(join(OUT, entry.name), { recursive: true });
    continue;
  }
  for (const file of await fs.readdir(join(OUT, entry.name))) for (const name of files(await read(join(OUT, entry.name, file), {}))) used.add(name);
}
// Ce qui ne sert plus ; mais rien de récent : un autre tournage est peut-être en route.
for (const name of await fs.readdir(join(OUT, "img"))) {
  const file = join(OUT, "img", name);
  if (!used.has(name) && Date.now() - (await fs.stat(file)).mtimeMs > 6 * 3_600_000) await fs.rm(file, { force: true });
}
if (failed.length) process.exit(1);
