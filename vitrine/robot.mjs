#!/usr/bin/env node
/**
 * Le robot de la vitrine. Il ouvre chaque démo depuis l'intérieur du serveur, photographie quelques écrans, au format
 * téléphone et au format ordinateur, et note ce qui y est écrit et où (survey.js). Le site en tire l'Excel d'avant et une
 * version de la démo qu'on peut explorer, sans jamais donner accès à la vraie.
 *
 *   node vitrine/robot.mjs                 les démos du portail marquées « devmaster.ai »
 *   node vitrine/robot.mjs escale nuvaxo   celles-là seulement
 *   --due      seulement celles qui ont changé, ou dont les photos ont une semaine
 *   --new      seulement celles qui n'ont encore jamais été photographiées
 *   --anyway   même au moindre doute (voir plus bas), une fois qu'on a regardé
 *
 * Une démo peut avoir un guide, demos/<nom>.json : par où entrer, quels écrans montrer, quoi retirer pour simplifier. Sans
 * guide, le robot se débrouille : il entre par le premier compte, et garde les écrans les plus riches du menu.
 * OUT : où ranger les photos (public/vitrine). EFFORT=0 : vite fait, pour régler un guide. FORMAT=phone ou wide : un seul.
 *
 * Il regarde, il n'écrit jamais dans une démo. Au moindre doute (page d'erreur, écran manquant, moitié des mots disparue), une
 * démo garde ses photos d'avant, et le robot finit en erreur : c'est ce qui prévient l'équipe.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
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
const running = JSON.parse(docker("inspect", ...docker("ps", "-q").trim().split("\n")));
/** Son adresse sur le réseau privé des démos : la barrière du portail ne garde que l'adresse publique. */
function inside(slug, service) {
  const own = running.filter((c) => Object.entries(c.Config.Labels).some(([k, v]) => /^traefik\.http\.routers\..*\.rule$/.test(k) && v.includes(`Host(\`${slug}.demo.devmaster.ai\`)`)));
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
/** Ce que la page est encore en train d'aller chercher. */
function follow(page) {
  page.pending = new Map();
  page.on("request", (r) => {
    // On change de page : ce que demandait l'ancienne n'arrivera plus.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) page.pending.clear();
    if (/^(document|script|stylesheet|image|font|fetch|xhr)$/.test(r.resourceType())) page.pending.set(r, { since: Date.now(), answered: false });
  });
  page.on("response", (r) => {
    const asked = page.pending.get(r.request());
    if (asked) asked.answered = true;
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
/**
 * « Messages » : le premier bouton, lien ou onglet visible qui porte ce mot. « css=… » : le premier élément du sélecteur qu'on
 * voit en entier. Une liste : le premier qui existe. Dans un guide, viser une place (« la première réservation ») plutôt qu'un
 * nom : les noms des démos changent avec les jours.
 */
async function target(page, name) {
  for (const one of [name].flat()) {
    if (!one.startsWith("css=")) {
      for (const role of ["button", "link", "tab"]) {
        const found = page.getByRole(role, { name: one }).filter({ visible: true });
        if (await found.count()) return found.first();
      }
      const text = page.getByText(one).filter({ visible: true });
      if ((await text.count()) || one === [name].flat().at(-1)) return text.first();
      continue;
    }
    const found = page.locator(one).filter({ visible: true });
    const whole = await found.evaluateAll((all) =>
      all.findIndex((e) => {
        const r = e.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.width > 60;
      }),
    );
    if (whole >= 0) return found.nth(whole);
    if ((await found.count()) || one === [name].flat().at(-1)) return found.first();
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
    if (step.origin) await page.setExtraHTTPHeaders({});
  }
}
async function act(page, base, step) {
  if (step.goto) {
    const answer = await page.goto(base + step.goto, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (answer && answer.status() >= 400) throw new Error(`${step.goto} répond ${answer.status()}`);
  }
  // Une démo peut n'accepter une connexion que depuis son adresse publique : le temps d'un geste, on dit qu'on en vient.
  if (step.origin) await page.setExtraHTTPHeaders({ origin: step.origin });
  if (step.click) await (await target(page, step.click)).click({ timeout: step.maybe ? 4000 : 15_000 });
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
/** « Démo : données fictives, remises à zéro chaque nuit » : c'est vrai, mais ce n'est pas l'appli. Ni les phrases à taire. */
const plain = (quiet) => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode()); ) {
    if (!quiet.some((word) => t.nodeValue.toLowerCase().includes(word.toLowerCase()))) continue;
    let e = t.parentElement;
    while (getComputedStyle(e).display === "inline" && e.parentElement) e = e.parentElement;
    e.dataset.vitrine = "gone";
  }
  for (const e of document.querySelectorAll("body *")) {
    const r = e.getBoundingClientRect();
    if (r.height && r.height < 64 && /^(?:(?:démo|demo|démonstration|demonstration)\b|演示)/i.test(e.innerText?.trim() ?? "") && !e.querySelector("nav, h1")) e.dataset.vitrine = "gone";
  }
};

// ---------- Prendre un écran ----------

/** Les images s'encodent pendant que le robot continue sa visite. Leur nom est leur empreinte : inchangée, rien à republier. */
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
    await write("avif", sharp(png).avif({ quality: 58, effort: EFFORT, chromaSubsampling: "4:4:4" }));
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
async function shoot(page, format, css, quiet = []) {
  const { width, height, long } = FORMATS[format];
  await dress(page, `html{scrollbar-width:none!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none!important}*,*::before,*::after{transition:none!important}nextjs-portal,[data-vitrine=gone]{display:none!important}${css}`);
  await page.evaluate(plain, quiet);
  // La souris est restée sur le dernier bouton : ce qu'elle survole change d'allure.
  await page.mouse.move(0, 0);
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
  const shot = { w: width, h: tall, src: save(await page.screenshot({ timeout: 60_000, fullPage: true, clip: { x: 0, y: 0, width, height: tall } })) };
  if (bar) {
    await dress(page, "[data-vitrine=bar]{visibility:visible!important;backdrop-filter:none!important}html *:not([data-vitrine=bar]):not([data-vitrine=bar] *){visibility:hidden!important}html,body{background:none!important}");
    const [x, y, w, h] = [Math.max(0, bar.x - 6), height - bar.y - bar.h - 12, Math.min(width, bar.w + 12), Math.min(bar.h + 12 + bar.y, bar.h + 18)];
    shot.bar = { ...bar, src: save(await page.screenshot({ timeout: 60_000, clip: { x, y, width: w, height: h }, omitBackground: true })), at: [x, height - y - h, w, h] };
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

/** Une page qui s'excuse. Certaines répondent pourtant 200. */
const SORRY = /introuvable|not found|n[’']existe (?:pas|plus)|(?:une|cette) erreur|erreur \d|server error|something went wrong|不存在|未找到|出错/i;
const poor = (shot) => (shot.words.map(([t]) => t).join("").length < 40 ? "rien à lire" : shot.missing ? "une image n'est pas arrivée" : SORRY.test(shot.title) ? `une page d'erreur (« ${shot.title} »)` : undefined);

/** Ce qu'un guide dit pour ce format, ou pour les deux. */
const placed = (where, format) => (where.phone || where.wide ? where[format] : where);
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
  // Une carte 3D sous du verre dépoli se redessine en dix secondes au lieu de deux.
  if (demo.webgl)
    await context.addInitScript(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("*, *::before, *::after { backdrop-filter: none !important }");
      document.adoptedStyleSheets = [sheet];
    });
  const page = await context.newPage();
  follow(page);
  page.setDefaultTimeout(15_000);
  const css = (from) => [from.css?.all, from.css?.[format]].filter(Boolean).join("\n");
  /** Une porte se mesure sur la page habillée, comme sur sa photo ; puis on la déshabille, sinon son style suivrait. */
  const measure = async (style, name) => {
    await dress(page, style);
    const button = await target(page, name);
    let box = await button.boundingBox({ timeout: 1500 }).catch(() => {});
    const href = box && (await button.evaluate((e) => e.closest("a")?.href));
    await undress(page);
    box ??= await button.boundingBox();
    return { button, href, box };
  };
  const shots = {};
  await play(page, base, demo.enter?.[lang] ?? demo.enter ?? [{ goto: "/" }], format);
  for (const screen of demo.screens) {
    if (screen.only && screen.only !== format) continue;
    try {
      // Un écran qu'on n'atteint qu'en touchant quelque chose dans un autre : on y repasse.
      const parent = demo.screens.find((s) => s.id === screen.from);
      for (const s of [parent, screen].filter(Boolean)) await play(page, base, s.steps ?? (s.goto ? [{ goto: s.goto, wait: s.wait }] : []), format);
      if (parent && screen.click) {
        const { button, href, box } = await measure(css(demo) + css(parent), screen.click);
        if (box && shots[parent.id]) shots[parent.id].doors.push({ ...box, to: screen.id });
        // Un lien fait pour un autre onglet : on le suit dans celui-ci.
        await page.evaluate(() => document.querySelectorAll("a[target]").forEach((a) => a.removeAttribute("target")));
        // Déshabillée, la page ne montre plus toujours ce qu'on touchait : on suit alors son lien.
        await button.click({ timeout: href ? 3000 : 15_000 }).catch((e) => (href ? page.goto(href, { waitUntil: "domcontentloaded" }) : Promise.reject(e)));
        await settle(page, screen.wait ?? 500);
      }
      let shot = await shoot(page, format, css(demo) + css(screen), demo.quiet);
      // Quelque chose manque, ou il n'y a pas même un titre : on lui laisse une deuxième chance.
      if (poor(shot) || !shot.headed) {
        await settle(page, 3000);
        shot = await shoot(page, format, css(demo) + css(screen), demo.quiet);
        if (poor(shot)) throw new Error(poor(shot));
      }
      const doors = [];
      for (const [to, where] of Object.entries(screen.doors ?? {})) {
        const name = placed(where, format);
        const { box } = name ? await measure(css(demo) + css(screen), name).catch(() => ({})) : {};
        if (box) doors.push({ ...box, to });
      }
      shots[screen.id] = { ...shot, url: address(page.url()), doors };
      console.log(`  ${demo.slug} ${lang} ${format} ${screen.id} « ${shots[screen.id].title} » ${shots[screen.id].h}px, ${shots[screen.id].words.length} mots`);
    } catch (e) {
      console.error(`  ! ${demo.slug} ${lang} ${format} ${screen.id} : ${e.message.split("\n")[0]}`);
    }
  }
  await context.close();
  // Un lien vers un écran qu'on a aussi photographié devient une porte ; les autres ne mènent nulle part.
  return Object.fromEntries(
    Object.entries(shots).map(([id, { links, doors, url, headed, missing, ...shot }]) => {
      const spots = links.flatMap(({ href, pinned, text, x, y, w, h }) => {
        // La même adresse ; ou le même chemin, avec un autre filtre, s'il n'y a qu'un écran à ce chemin.
        const others = href ? Object.keys(shots).filter((k) => k !== id) : [];
        const near = others.filter((k) => shots[k].url.split("?")[0] === address(href).split("?")[0]);
        const to = others.find((k) => shots[k].url === address(href)) ?? (near.length === 1 && shots[id].url.split("?")[0] !== address(href).split("?")[0] ? near[0] : undefined);
        if (!to) return [];
        // Dans la barre, on compte depuis le bas.
        if (shot.bar && pinned) return [{ x, y: height - y - h, w, h, to, text, pinned: true }];
        return [{ x, y, w, h, to, text, ...(demo.screens.find((s) => s.id === to).from === id && { deep: true }) }];
      });
      // Le lien suffit ; la porte mesurée en passant ne sert que si aucun lien ne mène à cet écran.
      const alone = doors
        .filter((d, i, all) => shots[d.to] && !spots.some((s) => s.to === d.to) && all.findIndex((o) => o.to === d.to) === i)
        .map(({ x, y, width: w, height: h, to }) => {
          const low = shot.bar && y + h > height - shot.bar.y - shot.bar.h && y >= height - shot.bar.y - shot.bar.h - 4;
          return { x, y: low ? height - y - h : y, w, h, to, text: "", ...(low ? { pinned: true } : { deep: true }) };
        });
      return [id, { ...shot, spots: [...spots, ...alone] }];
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

/** Tous les écrans d'une démo, dans une langue. */
async function capture(browser, demo, lang) {
  const [phone, wide] = await Promise.all(Object.keys(FORMATS).map((format) => (process.env.FORMAT && process.env.FORMAT !== format ? {} : visit(browser, demo, lang, format))));
  const screens = demo.screens
    .map(({ id, title }) => ({ id, title: title?.[lang] ?? title?.fr ?? (wide[id] ?? phone[id])?.title, phone: phone[id], wide: wide[id] }))
    .filter((s) => s.title);
  const hero = screens[0];
  if (hero?.id !== demo.screens[0].id || (!process.env.FORMAT && (!hero.phone || !hero.wide)) || [hero.phone, hero.wide].some((s) => s && s.words.length < 12)) throw new Error(`${lang} : l'écran principal n'est pas là`);
  for (const s of screens) for (const f of Object.keys(FORMATS)) delete s[f]?.title;
  return { slug: demo.slug, trade: demo.trade, guide: demo.guide, version: demo.version, path: path(demo, screens), screens };
}
/** Les mots d'un texte, sans les nombres ni les pluriels. */
const vocabulary = (text) => text.toLowerCase().split(/[^\p{L}]+/u).map((w) => w.replace(/[sx]$/, "")).filter((w) => w.length > 2);
/** Les mois et les jours : ils changent tout seuls. */
const calendar = (lang) => ["long", "short"].flatMap((style) => Array.from({ length: 366 }, (_, day) => new Date(2026, 0, 1 + day).toLocaleDateString(lang, { month: style, weekday: style })));
/**
 * Ce qui manque par rapport au guide, et ce qui a fondu depuis la dernière fois (avec le même guide : la moitié des mots). Et,
 * chez une démo qui ne se remet pas à zéro chaque nuit, les mots nouveaux de ses écrans où l'on écrit (`still`), sans nouvelle
 * version : un visiteur est passé par là, et cela ne doit pas finir sur la page.
 */
function doubts(demo, lang, now, before) {
  const found = [];
  const said = (shot) => vocabulary(shot.words.map(([t]) => t).join(" "));
  for (const { id, only, doors = {} } of demo.screens)
    for (const f of Object.keys(FORMATS).filter((f) => (!only || only === f) && (process.env.FORMAT ?? f) === f)) {
      const shot = now.screens.find((s) => s.id === id)?.[f];
      const old = before?.guide === demo.guide ? before.screens.find((s) => s.id === id)?.[f] : undefined;
      for (const [to, where] of Object.entries(doors)) if (shot && placed(where, f) && !shot.spots.some((d) => d.to === to)) found.push(`${lang} ${f} : ${id} ne mène plus à ${to}`);
      if (!shot) found.push(`${lang} ${f} : ${id} manque`);
      else if (old?.words.length >= 20 && shot.words.length < old.words.length / 2) found.push(`${lang} ${f} : ${id} passe de ${old.words.length} à ${shot.words.length} mots`);
      else if (demo.still?.includes(id) && old && before.version === demo.version) {
        const known = new Set([...said(old), ...vocabulary(calendar(lang).join(" "))]);
        const fresh = new Set(said(shot).filter((w) => !known.has(w)));
        if (fresh.size) found.push(`${lang} ${f} : ${id} ${NEWS} (« ${[...fresh].slice(0, 3).join(" », « ")} »)`);
      }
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
/** Le robot fait partie de la version : corrigé, il reprend tout. */
const self = createHash("sha256").update(await fs.readFile(import.meta.filename)).update(await fs.readFile(join(here, "survey.js"))).digest("hex");

const failed = [];
const demos = [];
for (const slug of asked.length ? asked : shown.map((d) => d.slug)) {
  try {
    const text = await fs.readFile(join(here, "demos", `${slug}.json`), "utf8").catch(() => "{}");
    const card = shown.find((d) => d.slug === slug);
    const guide = createHash("sha256").update(text).digest("hex").slice(0, 12);
    const demo = { slug, ...JSON.parse(text), guide };
    demo.trade ??= card?.industry ?? { fr: slug, en: slug, zh: slug };
    Object.assign(demo, inside(slug, demo.service));
    demo.version = createHash("sha256").update(demo.version + guide + self).digest("hex").slice(0, 12);
    // Une semaine au plus : les plannings des démos commencent aujourd'hui, leurs photos ne doivent pas vieillir.
    const fresh = sent[slug]?.version === demo.version && Date.now() - sent[slug].at < 7 * DAY - 36e5;
    if ((flags.includes("--due") && fresh) || (flags.includes("--new") && card?.photos)) console.log(`  ${slug} : rien de neuf`);
    else demos.push(demo);
  } catch (e) {
    failed.push(slug);
    console.error(`! ${slug} : ${e.message.split("\n")[0]}`);
  }
}
/** Un navigateur par démo et par langue : ce qui coince ici ne gêne pas ailleurs, et un champ de date s'écrit comme là-bas. */
const launch = (demo, lang) =>
  chromium.launch({
    env: { ...process.env, LANGUAGE: LOCALES[lang].replace("-", "_") },
    args: [
      // « .localhost » compte comme une adresse sûre : les cookies de connexion y passent sans certificat.
      `--host-resolver-rules=MAP ${demo.slug}.localhost ${demo.ip}`,
      "--force-color-profile=srgb",
      // Une carte 3D se dessine sans carte graphique, mais lentement : seulement pour une démo qui en a une.
      ...(demo.webgl ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--disable-3d-apis"]),
    ],
  });
await fs.mkdir(join(OUT, "img"), { recursive: true });
/** Le temps d'un navigateur. */
async function browse(demo, lang, go) {
  const browser = await launch(demo, lang);
  try {
    return await go(browser);
  } finally {
    await browser.close();
  }
}
for (const demo of demos) {
  try {
    if (!demo.screens) Object.assign(demo, await browse(demo, "fr", (browser) => discover(browser, demo)));
    const sheets = {};
    const doubt = [];
    for (const lang of demo.languages ?? ["fr"]) {
      sheets[lang] = await browse(demo, lang, (browser) => capture(browser, demo, lang));
      doubt.push(...doubts(demo, lang, sheets[lang], await read(join(OUT, demo.slug, `${lang}.json`))));
    }
    await saved();
    // Des photos un peu anciennes valent mieux qu'une démo amputée ; au bout de trois semaines, on prend ce qu'il y a.
    const wise = (sent[demo.slug] && Date.now() - sent[demo.slug].at < 21 * DAY) || doubt.some((d) => d.includes(NEWS));
    if (doubt.length && wise && !flags.includes("--anyway")) throw new Error(doubt.join(" ; "));
    if (doubt.length) {
      failed.push(demo.slug);
      console.error(`! ${demo.slug}, prise quand même : ${doubt.join(" ; ")}`);
    }
    await fs.rm(join(OUT, demo.slug), { recursive: true, force: true });
    await fs.mkdir(join(OUT, demo.slug), { recursive: true });
    for (const [lang, sheet] of Object.entries(sheets)) await fs.writeFile(join(OUT, demo.slug, `${lang}.json`), JSON.stringify(sheet));
    // Prises en pleine journée, elles seront refaites la nuit, sur une démo remise à zéro.
    ready[demo.slug] = flags.includes("--due") ? demo.version : "en journée";
    await fs.writeFile(join(OUT, READY), JSON.stringify(ready));
  } catch (e) {
    failed.push(demo.slug);
    console.error(`! ${demo.slug} garde ses photos d'avant : ${e.message.split("\n")[0]}`);
    await saved().catch(() => {});
  }
}

// La liste, dans l'ordre du portail : les démos qu'il montre, et dont on a les photos ; les autres s'en vont.
const cards = [];
for (const { slug, name, summary, industry } of shown) {
  const languages = (await fs.readdir(join(OUT, slug)).catch(() => [])).map((f) => f.replace(".json", ""));
  if (languages.length) cards.push({ slug, trade: (await read(join(here, "demos", `${slug}.json`), {})).trade ?? industry, name, summary, languages: ["fr", "en", "zh"].filter((l) => languages.includes(l)) });
}
await fs.writeFile(join(OUT, "index.json"), JSON.stringify({ demos: cards }, null, 1));
const used = new Set();
for (const entry of await fs.readdir(OUT, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "img") continue;
  if (!asked.length && !shown.some((d) => d.slug === entry.name)) {
    await fs.rm(join(OUT, entry.name), { recursive: true });
    continue;
  }
  for (const file of await fs.readdir(join(OUT, entry.name)))
    for (const s of (await read(join(OUT, entry.name, file), { screens: [] })).screens) for (const shot of [s.phone, s.wide]) for (const { src } of [shot, shot?.bar].filter(Boolean)) used.add(src);
}
for (const file of await fs.readdir(join(OUT, "img"))) if (!used.has(file.split(".")[0])) await fs.rm(join(OUT, "img", file));
if (failed.length) process.exit(1);
