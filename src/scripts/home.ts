/**
 * L'accueil. La page s'ouvre sur un Excel ; le nom « Devmaster » passe dessus et laisse derrière lui l'appli qu'il est devenu
 * (pass.ts), l'une de nos vraies démos (frame.ts). Un film se joue ensuite tout seul : on ouvre deux ou trois écrans, puis vient
 * la démo suivante. Dès qu'on touche, on a la main. Avec « réduire les animations », ou au retour d'une autre page, on arrive
 * directement à l'appli, et rien ne bouge sans qu'on le demande.
 */
import { contact } from "./contact";
import { draw, type Labels } from "./excel";
import { Frame, roomy, type Demo, type Screen } from "./frame";
import { Pass } from "./pass";

interface Data {
  demos: { trade: string; url: string }[];
  first: Demo;
  excel: { files: string[]; notes: string[] };
  talk: Parameters<typeof contact>[0];
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const main = stage.querySelector("main")!;
const place = $("app");
const before = $("before");
const name = $("brand");
const trades = $("trades");
const names = [...trades.querySelectorAll("button")];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Un seul écran, qui commence toujours en haut : on n'y revient pas à moitié défilé.
history.scrollRestoration = "manual";

// ---------- Les démos ----------

const loaded: (Promise<Demo> | undefined)[] = [Promise.resolve({ ...data.first, trade: data.demos[0]!.trade })];
const load = (i: number) =>
  (loaded[i] ??= fetch(data.demos[i]!.url, { signal: AbortSignal.timeout?.(8000) })
    .then((r) => (r.ok ? (r.json() as Promise<Demo>) : Promise.reject(new Error(`${r.status} ${r.url}`))))
    .then((d) => ({ ...d, trade: data.demos[i]!.trade }))
    // Le réseau reviendra peut-être.
    .catch((e) => ((loaded[i] = undefined), Promise.reject(e))));

/** La démo demandée, et celle qu'on voit. */
let turn = 0;
let shown = 0;
/** Une demande en remplace une autre. */
let asking = 0;
/** Une démo arrive : on ne la coupe pas. Ce qu'on demande entre-temps attend. */
let busy = false;
let arriving: Promise<unknown> = Promise.resolve();
let wanted: number | undefined;
/** Le film continue tant que personne n'a touché. */
let film = 0;
const stop = () => {
  film++;
  finger.hidden = true;
  // Celle que le film allait chercher ne viendra pas toute seule.
  if (busy || turn === shown) return;
  asking++;
  turn = shown;
  mark();
};
const frame = new Frame(place, stop);
const talk = contact(data.talk);

const labels = (i: number, demo: Demo, screen: Screen): Labels => ({
  file: data.excel.files[i % data.excel.files.length]!.replace("{t}", screen.title).replace("{y}", String(new Date().getFullYear())),
  title: screen.title,
  tabs: demo.screens.map((s) => s.title),
  notes: data.excel.notes,
});
/** Celle qu'on a demandée en dernier. */
const next = () => wanted ?? turn;
/** Le métier demandé vient au milieu de la rangée, comme les modes d'un appareil photo. */
function mark(smooth = true) {
  names.forEach((b, i) => b.setAttribute("aria-pressed", String(i === next())));
  const b = names[next()]!;
  trades.scrollTo({ left: b.offsetLeft + b.offsetWidth / 2 - trades.clientWidth / 2, behavior: smooth && !calm.matches ? "smooth" : "instant" });
}
async function show(i: number) {
  if (busy || i === turn) return;
  turn = i;
  mark();
  const mine = ++asking;
  try {
    const demo = await load(i);
    if (mine !== asking) return;
    busy = true;
    await (arriving = frame.change(demo, labels(i, demo, frame.hero(demo))));
    shown = i;
    talk.about(demo.trade);
    void load((i + 1) % names.length).catch(() => {});
  } catch (e) {
    if (mine !== asking) return;
    // Elle n'est pas venue : on reste sur celle qu'on voit.
    console.error(e);
    turn = shown;
    mark();
  } finally {
    if (busy && mine === asking) free();
  }
}
const step = (n: number) => (next() + n + names.length) % names.length;
/** On choisit : la démo arrive, puis se montre un peu ; elle ne passera pas à la suivante sans qu'on le demande. */
async function pick(i: number) {
  stop();
  const calmly = film;
  // Le métier qu'on regarde déjà : retour à son premier écran.
  if (i === shown && !busy) return frame.go(frame.hero().id);
  if (busy) {
    wanted = i;
    mark();
    return frame.hurry();
  }
  await show(i);
  // Le visiteur a touché l'appli pendant qu'elle arrivait : elle est à lui.
  if (shown === i && film === calmly) void play(false);
}
/** C'est fini : et ce qu'on a demandé entre-temps ? */
function free() {
  busy = false;
  const i = wanted;
  wanted = undefined;
  if (i !== undefined && i !== turn) void pick(i);
}
names.forEach((b, i) => b.addEventListener("click", () => void pick(i)));

// ---------- Le film ----------

const finger = Object.assign(document.createElement("i"), { id: "finger", hidden: true });
place.append(finger);
/** Attendre, sauf si la page n'est pas sous les yeux de quelqu'un. */
async function pause(ms: number) {
  await wait(ms);
  while (document.hidden || pass?.at || $("contact").classList.contains("open")) await wait(300);
}
async function play(on = true) {
  if (calm.matches) return;
  const now = ++film;
  const over = () => now !== film;
  let at: { x: number; y: number } | undefined;
  for (;;) {
    for (const id of frame.path().slice(1)) {
      await pause(2300);
      if (over()) return;
      const to = await frame.door(id);
      if (over()) return;
      if (to) {
        // Le doigt arrive, touche, et l'appli répond.
        at ??= { x: place.clientWidth * 0.62, y: place.clientHeight * 0.72 };
        const [from, goal] = [at, to].map((p) => `translate(${p.x}px, ${p.y}px)`) as [string, string];
        finger.hidden = false;
        const options: KeyframeAnimationOptions = { duration: 950, easing: "cubic-bezier(0.5, 0, 0.2, 1)", fill: "both" };
        await finger.animate([{ transform: `${from} scale(1)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: `${goal} scale(1)`, opacity: 1 }], options).finished;
        await finger.animate([{ transform: `${goal} scale(1)` }, { transform: `${goal} scale(0.78)` }, { transform: `${goal} scale(1)` }], { duration: 260 }).finished;
        at = to;
        if (over()) return;
      }
      await frame.go(id, to?.door);
      finger.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 350, fill: "both" });
    }
    await pause(3000);
    if (over() || !on || names.length < 2) return;
    at = undefined;
    // La suivante ; si elle ne vient pas, celle d'après.
    const last = shown;
    for (let n = 1; n < names.length && shown === last && !over(); n++) await show((last + n) % names.length);
    if (over()) return;
  }
}

// ---------- Les gestes ----------

// Balayer la fenêtre : la démo d'à côté.
let start: PointerEvent | undefined;
let swiped = false;
// À deux doigts, on agrandit : ce n'est pas un balayage.
place.addEventListener("pointerdown", (e) => ((start = e.isPrimary ? e : undefined), (swiped = false), stop()));
// On lâche parfois la souris hors de la fenêtre.
addEventListener("pointerup", (e) => {
  if (!start || start.pointerId !== e.pointerId) return;
  const [dx, dy] = [e.clientX - start.clientX, e.clientY - start.clientY];
  start = undefined;
  if (Math.abs(dx) < 46 || Math.abs(dx) < 1.8 * Math.abs(dy)) return;
  swiped = true;
  void pick(step(dx < 0 ? 1 : -1));
});
addEventListener("pointercancel", () => (start = undefined));
place.addEventListener("wheel", stop, { passive: true });
place.addEventListener("focusin", stop);
// Un balayage n'est pas un toucher.
place.addEventListener("click", (e) => swiped && (e.stopPropagation(), (swiped = false)), true);
addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  e.preventDefault();
  void pick(step(e.key === "ArrowRight" ? 1 : -1));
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
    if (i !== next()) void pick(i);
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
for (const type of ["pointerdown", "wheel"]) trades.addEventListener(type, stop, { passive: true });

// ---------- Le passage ----------

let pass: Pass | undefined;
const rect = (el: HTMLElement) => {
  const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
  return { x: b.x - a.x, y: b.y - a.y, h: b.height };
};
/** Pose sur la page l'Excel de l'écran qu'on regarde ; `open` : le nom est déjà en haut, on va le tirer. */
function cover(open = false) {
  pass?.land();
  scrollTo(0, 0);
  frame.top();
  const W = root.clientWidth;
  const phone = W < 700;
  const full = stage.clientHeight - (phone ? 44 : 60);
  const { x, y, h } = rect(place);
  draw(before.querySelector("canvas")!, frame.shot(), { W, H: full, x, y, scale: frame.scale, end: Math.min(y + h, full - 32), band: 56, formula: 28, letters: 26, left: phone ? 26 : 40, tabs: 32 }, labels(turn, frame.demo, frame.screen));
  const folds = [trades, $("contact")].map((el) => ({ el, line: rect(el).y + 40, dy: 18 }));
  return (pass = new Pass({ paper: before, light: $("light"), name, full, mid: y - 18, folds, open }));
}
/** Pressé ? Toucher l'écran, défiler, ou une touche : on abrège. */
function hasten(go: () => void) {
  const off = new AbortController();
  for (const type of ["pointerdown", "keydown", "wheel"]) addEventListener(type, (e) => e.target !== name && go(), { signal: off.signal, passive: true });
  return () => off.abort();
}
/** Tiré à fond, ou simplement touché : la démo suivante. Si elle tarde, l'Excel ne reste pas devant : on revoit la même. */
let coming = false;
async function another() {
  busy = coming = true;
  let quick = false;
  let rising = false;
  const rest = hasten(() => ((quick = true), rising && pass!.finish()));
  try {
    const p = pass?.at ? pass : cover(true);
    const i = step(1);
    const ready = load(i).then((demo) => frame.fetch(demo)).catch(() => undefined);
    const [demo] = await Promise.all([Promise.race([ready, wait(3000).then(() => undefined)]), p.fall()]);
    if (demo) await frame.open(demo).then(() => (turn = shown = i), () => {});
    mark();
    cover();
    for (let left = 600; left > 0 && !quick; left -= 50) await wait(50);
    rising = true;
    if (quick) pass!.finish();
    await pass!.rise();
    talk.about(frame.demo.trade);
  } finally {
    rest();
    coming = false;
    free();
  }
}
/** L'Excel revient sous le doigt ; on lâche, le nom remonte. */
name.addEventListener("mousedown", (e) => e.preventDefault());
name.addEventListener("pointerdown", async (e) => {
  if (e.button || calm.matches || !frame.screen || coming) return;
  stop();
  let at = e;
  if (busy && !pass?.at) {
    // Une démo arrive dans la fenêtre : elle se presse, et le nom suit le doigt juste après.
    const off = new AbortController();
    let down = true;
    name.setPointerCapture(e.pointerId);
    name.addEventListener("pointermove", (m) => (at = m), { signal: off.signal });
    for (const end of ["pointerup", "pointercancel"]) name.addEventListener(end, () => (down = false), { signal: off.signal });
    frame.hurry();
    await arriving.catch(() => {});
    await wait(0);
    off.abort();
    if (busy) return;
    stop();
    if (!down) return void another();
  }
  if (!pass?.at) cover(true);
  pass!.hold(at, () => !busy && (void another(), true));
});

// ---------- L'arrivée ----------

async function arrive() {
  const back = performance.getEntriesByType("navigation").some((n) => (n as PerformanceNavigationTiming).type === "back_forward");
  // Le script a trop tardé, et la page s'est montrée seule : on ne la recouvre pas.
  const late = getComputedStyle(main).opacity === "1";
  const demo = await loaded[0]!;
  const here = frame.open(demo).then(() => true, () => false);
  mark(false);
  if (calm.matches || back || late) {
    root.classList.add("ready");
    await here;
  } else {
    busy = true;
    cover();
    root.classList.add("ready");
    const rest = hasten(() => pass!.finish());
    await Promise.all([Promise.race([here, wait(5000)]), wait(900)]);
    if (pass!.at) await pass!.rise();
    rest();
    free();
  }
  talk.about(demo.trade);
  void load(step(1)).catch(() => {});
  // Sa photo n'est pas venue : on n'attend pas devant une fenêtre vide.
  if (!(await here)) await show(step(1));
  void play();
}
/** L'écran change vraiment de taille en plein passage : on se pose tout de suite. (Safari prévient aussi quand sa barre se replie.) */
let size = [innerWidth, stage.clientHeight].join();
addEventListener("resize", () => {
  const next = [innerWidth, stage.clientHeight].join();
  if (next === size) return;
  if (pass?.at) pass.land();
  mark(false);
  size = next;
});
void arrive();
