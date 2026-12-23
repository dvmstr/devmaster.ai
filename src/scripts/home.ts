/**
 * L'accueil. Une idée s'écrit dans la barre (bar.ts) ; la lumière en part, passe sur un Excel (pass.ts), et chacune de ses cases
 * va se poser dans l'appli qu'il devient (morph.ts) : l'une de nos vraies démos, dont le film se joue alors (frame.ts). Puis la
 * suivante. Le visiteur regarde ; il peut choisir un métier, faire revenir l'Excel en tirant le nom, ou écrire son idée.
 *
 * Tout tient dans une boucle : un film, une démo, un film, une démo. Ce que fait le visiteur n'y change que deux choses : la démo
 * qui vient, et le moment où elle vient. Avec « réduire les animations », rien ne bouge sans qu'on le demande.
 */
import { Bar } from "./bar";
import { draw, origin, type Labels } from "./excel";
import { Frame, roomy, type Demo } from "./frame";
import { Morph } from "./morph";
import { Pass } from "./pass";

interface Card {
  trade: string;
  /** L'idée qui la demande, et les mots qui la font venir. */
  idea: string;
  calls: string;
  url: string;
}
interface Data {
  demos: Card[];
  first: Demo;
  excel: { files: string[]; notes: string[] };
  talk: ConstructorParameters<typeof Bar>[0];
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const place = $("app");
const name = $("brand");
const trades = $("trades");
const names = [...trades.querySelectorAll("button")];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const frame = new Frame(place);
const bar = new Bar(data.talk);

// ---------- Les démos ----------

const loaded: (Promise<Demo> | undefined)[] = [Promise.resolve({ ...data.first, trade: data.demos[0]!.trade })];
const load = (i: number) =>
  (loaded[i] ??= fetch(data.demos[i]!.url, { signal: AbortSignal.timeout?.(8000) })
    .then((r) => (r.ok ? (r.json() as Promise<Demo>) : Promise.reject(new Error(`${r.status} ${r.url}`))))
    .then((d) => ({ ...d, trade: data.demos[i]!.trade }))
    // Le réseau reviendra peut-être.
    .catch((e) => ((loaded[i] = undefined), Promise.reject(e))));

/** Celle qu'on voit, celle qui arrive, et celle qu'on a demandée. */
let shown = 0;
let coming: number | undefined;
let wanted: number | undefined;
/** Celle qu'on verra bientôt : deux flèches de suite, c'est deux démos plus loin. */
const next = () => wanted ?? coming ?? shown;
/** On a demandé quelque chose : ce qui est en train d'arriver se presse. */
let hurried = false;
let pass: Pass | undefined;
const step = (n: number) => (next() + n + names.length) % names.length;

function pick(i: number) {
  wanted = i;
  mark(i);
  hurried = true;
  pass?.finish();
  frame.stop();
}
/** Le métier demandé vient au milieu de la rangée, comme les modes d'un appareil photo. */
function mark(i: number, smooth = true) {
  names.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
  const b = names[i]!;
  trades.scrollTo({ left: b.offsetLeft + b.offsetWidth / 2 - trades.clientWidth / 2, behavior: smooth && !calm.matches ? "smooth" : "instant" });
}
frame.progress = (part) => names[shown]!.style.setProperty("--part", String(part));

// ---------- L'Excel devient l'appli ----------

const labels = (i: number, demo: Demo): Labels => ({
  file: data.excel.files[i % data.excel.files.length]!.replace("{t}", demo.title).replace("{y}", String(new Date().getFullYear())),
  title: demo.title,
  tabs: demo.tabs.includes(demo.title) ? demo.tabs : [demo.title, ...demo.tabs],
  notes: data.excel.notes,
});
const layer = (id: string) => $<HTMLCanvasElement>(id);
/** Pose sur la page entière l'Excel de la démo qu'on voit ; `open` : la lumière est déjà en haut, on va la tirer. */
function cover(open = false) {
  pass?.land();
  scrollTo(0, 0);
  const at = (el: Element) => {
    const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
    return { x: b.x - a.x, y: b.y - a.y, w: b.width, h: b.height };
  };
  const [app, box] = [at(place), at($("bar"))];
  const W = root.clientWidth;
  // La lumière part du milieu de la barre.
  const full = Math.round(box.y + box.h / 2);
  const shot = frame.shot();
  const phone = W < 700;
  const [band, formula, letters, tabs, under, left] = [56, 28, 24, 32, box.h / 2 + 8, phone ? 26 : 40];
  const top = band + formula + letters;
  const lines = phone ? 21 : 42;
  const end = full - under - tabs;
  const [x0, y0] = origin(shot);
  const k = (W - left) / (shot.w - x0);
  const ky = Math.max(k * 0.55, Math.min(k * 1.12, (end - top - lines) / (shot.h - y0)));
  const [sheet, ink] = [layer("sheet"), document.createElement("canvas")];
  const pieces = draw(sheet, shot, { W, H: full, x: left - x0 * k, y: top + lines - y0 * ky, kx: k, ky, end, band, formula, letters, left, tabs, under }, labels(shown, frame.demo), ink);
  const morph = new Morph({ canvas: layer("fly"), W, H: Math.ceil(stage.clientHeight), sheet, ink, photo: frame.photo, app: { w: shot.w, x: app.x + frame.left, y: app.y, k: frame.scale }, seen: [app.x, app.y, app.w, app.h], pieces }, open);
  return (pass = new Pass({ paper: $("before"), light: $("light"), name, full, time: 2500, folds: [{ el: trades, line: at(trades).y + 30, dy: 16 }], morph, open, mark: "passing" }));
}
/** Pose dans la fenêtre l'Excel de la démo qui vient : il descend sur celle d'avant. */
async function drop(demo: Demo, i: number) {
  const { clientWidth: W, clientHeight: H } = place;
  const shot = frame.shot(demo);
  const photo = frame.fetch(demo);
  const [sheet, ink] = [layer("sheet-in"), document.createElement("canvas")];
  const [band, letters, left, tabs] = [32, 21, W < 700 ? 25 : 34, 27];
  const [x0, y0] = origin(shot);
  const k = (W - left) / (shot.w - x0);
  const ky = Math.max(k * 0.55, Math.min(k, (H - tabs - band - letters) / (shot.h - y0)));
  const pieces = draw(sheet, shot, { W, H, x: left - x0 * k, y: band + letters - y0 * ky, kx: k, ky, end: H - tabs, band, formula: 0, letters, left, tabs }, labels(i, demo), ink);
  const paper = $("before-in");
  const light = $("light-in");
  const down = new Pass({ paper, light, full: H, time: 900, open: true });
  pass = down;
  await down.fall(620);
  await photo;
  await frame.open(demo);
  const scale = frame.scale;
  const morph = new Morph({ canvas: layer("fly-in"), W, H, sheet, ink, photo: frame.photo, app: { w: shot.w, x: frame.left, y: 0, k: scale }, seen: [0, 0, W, H], pieces }, false);
  return (pass = new Pass({ paper, light, full: H, time: 1750, morph }));
}

/** Pressé ? Toucher l'écran, ou une touche : on abrège. */
function hasten() {
  const off = new AbortController();
  for (const type of ["pointerdown", "keydown", "wheel"])
    addEventListener(type, (e) => name.contains(e.target as Node) || ((hurried = true), pass?.finish()), { signal: off.signal, passive: true });
  return () => off.abort();
}
/** Une autre démo arrive, dans la fenêtre ou, quand on a tiré le nom, sur la page entière. */
async function change(i: number, whole = false) {
  hurried = false;
  [coming, wanted] = [i, undefined];
  mark(i);
  const rest = hasten();
  try {
    const demo = await load(i);
    if (calm.matches) {
      await frame.open(demo);
      shown = i;
      return bar.about(demo.trade);
    }
    if (whole) {
      const falling = pass?.busy ? pass : cover(true);
      await Promise.all([falling.fall(), frame.fetch(demo)]);
      await frame.open(demo);
      shown = i;
      cover();
    } else {
      frame.progress(0);
      await drop(demo, i);
      shown = i;
    }
    bar.about(demo.trade);
    await bar.tell(data.demos[i]!.idea, () => hurried);
    if (hurried) pass!.finish();
    await pass!.rise();
  } finally {
    // Même si elle n'arrive pas : l'Excel remonte sur la démo d'avant.
    if (pass?.busy) await pass.rise();
    rest();
    bar.hush();
    coming = undefined;
  }
  void load((i + 1) % names.length).then((next) => frame.fetch(next)).catch(() => {});
}

// ---------- La boucle ----------

/** On tire le nom : la boucle attend qu'on le lâche. `next` : tiré à fond, ou touché, il amène la suivante. */
let pulled: { over: Promise<void>; free: () => void; next: boolean } | undefined;

async function live() {
  await arrive();
  for (;;) {
    if (!pulled && wanted === undefined) await frame.play();
    if (pulled) {
      const pull = pulled;
      await pull.over;
      pulled = undefined;
      if (!pull.next && wanted === undefined) continue;
      if (pull.next) {
        await go(step(wanted === undefined ? 1 : 0), true);
        continue;
      }
    }
    // Le visiteur écrit, choisit, ou n'est plus là : on ne lui change pas la démo sous les yeux.
    while (wanted === undefined && !pulled && (bar.taken || document.hidden)) await wait(250);
    if (pulled) continue;
    if (wanted === undefined && (names.length < 2 || calm.matches)) {
      await wait(400);
      continue;
    }
    await go(step(wanted === undefined ? 1 : 0), false);
  }
}
/** Si elle ne vient pas : celle d'après ; ou, si c'est le visiteur qui l'a demandée, on reste sur celle qu'on voit. */
async function go(i: number, whole: boolean) {
  const asked = wanted !== undefined;
  for (let n = 0; n < names.length; n++) {
    try {
      return await change((i + n) % names.length, whole);
    } catch (e) {
      console.error(e);
      mark(shown);
      if (asked || wanted !== undefined) return;
      await wait(300);
    }
  }
  await wait(5000);
}

async function arrive() {
  const back = performance.getEntriesByType("navigation").some((n) => (n as PerformanceNavigationTiming).type === "back_forward");
  // Le script a trop tardé, et la page s'est montrée seule : on ne la recouvre pas.
  const late = getComputedStyle(stage.querySelector("main")!).opacity === "1";
  const demo = await loaded[0]!;
  mark(0, false);
  bar.about(demo.trade);
  const here = frame.adopt(demo).then(() => true, () => false);
  if (calm.matches || back || late) root.classList.add("ready");
  else {
    const rest = hasten();
    cover();
    const told = bar.tell(data.demos[0]!.idea, () => hurried);
    root.classList.add("ready");
    // Les cases ont besoin de la première image pour savoir ce qu'elles deviennent.
    await Promise.all([told, Promise.race([here, wait(6000)])]);
    if (hurried) pass!.finish();
    await pass!.rise();
    rest();
    bar.hush();
  }
  if (names.length > 1) void load(1).then((next) => frame.fetch(next)).catch(() => {});
  // Son image n'est pas venue : on n'attend pas devant une fenêtre vide.
  if (!(await here)) wanted ??= step(1);
}

// ---------- Les gestes ----------

names.forEach((b, i) => b.addEventListener("click", () => pick(i)));

// La fenêtre : la balayer amène la démo d'à côté ; la toucher arrête le film, ou le reprend.
let start: PointerEvent | undefined;
place.addEventListener("pointerdown", (e) => (start = e.isPrimary ? e : undefined));
addEventListener("pointerup", (e) => {
  if (!start || start.pointerId !== e.pointerId) return;
  const [dx, dy] = [e.clientX - start.clientX, e.clientY - start.clientY];
  start = undefined;
  if (Math.abs(dx) > 46 && Math.abs(dx) > 1.8 * Math.abs(dy)) pick(step(dx < 0 ? 1 : -1));
  else if (Math.hypot(dx, dy) < 10 && !pass?.busy) frame.toggle();
});
addEventListener("pointercancel", () => (start = undefined));
addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest("textarea, a, summary")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") (e.preventDefault(), pick(step(e.key === "ArrowRight" ? 1 : -1)));
  else if (e.key === " " && !(e.target as Element).closest("button")) (e.preventDefault(), frame.toggle());
});

// Faire glisser la rangée des métiers : quand elle s'arrête, celui qui est au milieu. Un simple toucher, lui, est un clic. Au
// format ordinateur, elle ne se centre pas : on touche le métier qu'on veut.
let slid = false;
let touching = false;
let from = 0;
let settling = 0;
function settle() {
  clearTimeout(settling);
  settling = window.setTimeout(() => {
    if (touching || !slid) return;
    slid = false;
    if (roomy.matches) return;
    const mid = trades.scrollLeft + trades.clientWidth / 2;
    const gap = (b: HTMLElement) => Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid);
    const i = names.indexOf(names.reduce((a, b) => (gap(b) < gap(a) ? b : a)));
    if (i !== next()) pick(i);
  }, 160);
}
trades.addEventListener("touchstart", () => ([touching, slid, from] = [true, false, trades.scrollLeft]), { passive: true });
for (const end of ["touchend", "touchcancel"])
  trades.addEventListener(end, () => {
    touching = false;
    slid ||= Math.abs(trades.scrollLeft - from) > 4;
    if (slid) settle();
  });
trades.addEventListener("scroll", () => slid && settle());
trades.addEventListener("wheel", () => ((slid = true), settle()), { passive: true });

// Tirer le nom : l'Excel revient sous le doigt ; on lâche, la lumière remonte. Tiré à fond, ou simplement touché : la suivante.
name.addEventListener("mousedown", (e) => e.preventDefault());
name.addEventListener("pointerdown", async (e) => {
  if (e.button || calm.matches || !frame.photo) return;
  // Une démo arrive : elle se presse, et le nom répondra juste après.
  if (pass?.busy && pass.full !== stageLight()) return void ((hurried = true), pass.finish());
  if (!pulled) {
    let free = () => {};
    pulled = { over: new Promise<void>((r) => (free = r)), free, next: false };
  }
  const mine = pulled;
  if (!pass?.busy) (frame.rewind(), cover(true));
  const now = pass!;
  now.hold(e, () => ((mine.next = true), mine.free(), true));
  void now.rest().then(mine.free);
});
const stageLight = () => {
  const box = $("bar").getBoundingClientRect();
  return Math.round(box.y - stage.getBoundingClientRect().y + box.height / 2);
};

// ---------- Ce qu'il écrit ----------

/** Les mots d'une phrase, sans accents, sans pluriels, sans leur fin quand ils sont longs : « hôtels » vaut « hôtel ». */
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .map((w) => (/\p{Script=Han}/u.test(w) ? w : w.replace(/[sx]$/, "").slice(0, 7)));
const called = data.demos.map((d) => new Set(plain(`${d.trade} ${d.calls}`)));
/** Il parle de mariage : la démo mariage arrive. Un mot qui en appelle plusieurs ne dit rien. */
bar.heard = (text) => {
  const said = plain(text);
  const han = text.replace(/[^\p{Script=Han}]/gu, "");
  // On compte les lettres reconnues : dans « le plan de table de mes mariages », « mariages » pèse plus que « plan ».
  const weigh = (list: string[]) => new Set(list).size && [...new Set(list)].join("").length;
  const score = called.map((words) => weigh([...said.filter((w) => words.has(w)), ...[...words].filter((w) => /\p{Script=Han}/u.test(w) && han.includes(w))]));
  const best = Math.max(...score);
  const i = score.indexOf(best);
  if (best && score.filter((s) => s === best).length === 1 && i !== next()) pick(i);
};

// ---------- Le menu : langue, mentions légales ----------

const menu = $<HTMLDetailsElement>("menu");
document.addEventListener("pointerdown", (e) => menu.contains(e.target as Node) || (menu.open = false));
menu.addEventListener("keydown", (e) => e.key === "Escape" && ((menu.open = false), menu.querySelector("summary")!.focus()));

// ---------- La fenêtre du navigateur change ----------

/** En plein passage, on se pose tout de suite. (Safari prévient aussi quand sa barre se replie.) */
let size = [innerWidth, stage.clientHeight].join();
addEventListener("resize", () => {
  const now = [innerWidth, stage.clientHeight].join();
  if (now === size) return;
  size = now;
  pass?.land();
  mark(next(), false);
});
roomy.addEventListener("change", () => pick(next()));

void live();
