/**
 * L'accueil. Un Excel couvre la page (pass.ts) ; une idée s'écrit dans la barre, sous lui (bar.ts) ; la lumière en part, remonte,
 * et chacune de ses cases va se poser dans l'appli qu'il devient (morph.ts) : l'une de nos vraies démos, dont le film se joue alors
 * (frame.ts), pendant qu'un client prend la parole (voice.ts). Puis l'Excel suivant descend.
 *
 * Une seule règle : **on ne change jamais d'appli sans passer par son Excel.** Il descend tout seul à la fin d'un film ; quand on
 * touche un métier, ou qu'on écrit son idée ; quand on tire le nom ; et quand on pousse la rangée (ring.ts) ou la fenêtre : il tombe
 * sous le doigt, et tant qu'on pousse, ce sont les Excel des métiers qui défilent (book.ts). On lâche : il devient l'appli. Il ne
 * gêne jamais qui choisit, parce qu'il s'arrête au-dessus des métiers, et qu'on peut continuer à les pousser quand il est là.
 *
 * Tout tient dans une boucle : un film, une démo, un film, une démo. Ce que fait le visiteur n'y change que deux choses : la démo
 * qui vient, et le moment où elle vient. Avec « réduire les animations », rien ne bouge sans qu'on le demande.
 */
import { Bar } from "./bar";
import { Book, type Leaf } from "./book";
import { draw, origin, type Labels, type Shot as Sheet } from "./excel";
import { Frame, roomy, thrifty, type Demo } from "./frame";
import { Morph } from "./morph";
import { Pass } from "./pass";
import { Ring } from "./ring";
import { Voice } from "./voice";

interface Card {
  trade: string;
  /** L'idée qui la demande, et les mots qui la font venir. */
  idea: string;
  calls: string;
  /** Les avis qui vont avec, par leur rang dans la page. */
  quotes: number[];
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
const ring = new Ring(trades, names);
const voice = new Voice($("voice"), data.demos.map((d) => d.quotes));

// ---------- Les démos ----------

/** Celles qui sont là. */
const ready: (Demo | undefined)[] = [{ ...data.first, trade: data.demos[0]!.trade }];
const loaded: (Promise<Demo> | undefined)[] = [Promise.resolve(ready[0]!)];
const load = (i: number) =>
  (loaded[i] ??= fetch(data.demos[i]!.url, { signal: AbortSignal.timeout?.(8000) })
    .then((r) => (r.ok ? (r.json() as Promise<Demo>) : Promise.reject(new Error(`${r.status} ${r.url}`))))
    .then((d) => (ready[i] = { ...d, trade: data.demos[i]!.trade }))
    // Le réseau reviendra peut-être.
    .catch((e) => ((loaded[i] = undefined), Promise.reject(e))));

/** Celle qu'on voit, celle qui arrive, et celle qu'on a demandée. */
let shown = 0;
let coming: number | undefined;
let wanted: number | undefined;
/** Celle qu'on verra bientôt. */
const next = () => wanted ?? coming ?? shown;
const turnOf = (rank: number) => ((rank % names.length) + names.length) % names.length;
let pass: Pass | undefined;

/** Pressé : ce qui est en train d'arriver finit tout de suite. */
let hurried = false;
function hurry() {
  hurried = true;
  pass?.finish();
}
/** Le visiteur décide autre chose : ce qui arrivait n'arrivera pas, et l'Excel reste où il est, à qui le prend. */
let turn = 0;
/** Il a poussé jusqu'à une autre appli : tout va plus vite que lorsque la page se joue seule. */
let pushed = false;
function interrupt() {
  turn++;
  coming = undefined;
  pushed = false;
  frame.keep();
  bar.hush();
  pass?.cut();
}
/** Il tient l'Excel, par le nom ou en poussant de côté : la boucle attend qu'il le lâche. */
let hand: { over: Promise<void>; free: () => void } | undefined;
let grips = 0;
function grip() {
  if (!hand) {
    let free = () => {};
    hand = { over: new Promise<void>((r) => (free = r)), free };
  }
  return ++grips;
}
function release(mine: number) {
  if (mine !== grips) return;
  hand?.free();
  hand = undefined;
}

function pick(i: number) {
  // Il pousse encore : dès que c'est posé.
  if (hand) return void hand.over.then(() => pick(i));
  // Elle arrive déjà.
  if (i === coming) return hurry();
  interrupt();
  wanted = i;
  mark(i);
  pass?.follow(1);
  frame.stop();
}
/** Le métier demandé vient au milieu de la rangée, comme les modes d'un appareil photo. */
function mark(i: number, smooth = true) {
  light(i);
  ring.to(i, smooth);
}
let lit = -1;
function light(i: number) {
  if (i === lit) return;
  lit = i;
  names.forEach((b, k) => {
    b.setAttribute("aria-pressed", String(k === i));
    b.style.setProperty("--part", "0");
  });
}
frame.progress = (part) => names[shown]!.style.setProperty("--part", String(part));

// ---------- La phrase, puis un client ----------

/** Le temps de lire la phrase, et de voir l'appli se mettre au travail. */
const HEARD = 3;
frame.watched = (seconds) => {
  const { y, h } = pass?.busy ? at(voice.place) : { y: 0, h: 0 };
  // Ce qui change derrière l'Excel ne se voit pas.
  voice.say(seconds < HEARD ? undefined : shown, !!pass?.busy && pass.at > y + h);
};
// Sans film, on reste devant une image : le temps qu'il faut pour lire l'avis.
if (!voice.empty) frame.linger = 9000;

// ---------- L'Excel devient l'appli ----------

const at = (el: Element) => {
  const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
  return { x: b.x - a.x, y: b.y - a.y, w: b.width, h: b.height };
};
const labels = (i: number, demo?: Demo): Labels => {
  const title = demo?.title ?? data.demos[i]!.trade;
  const tabs = demo?.tabs ?? [];
  return {
    file: data.excel.files[i % data.excel.files.length]!.replace("{t}", title).replace("{y}", String(new Date().getFullYear())),
    title,
    tabs: tabs.includes(title) ? tabs : [title, ...tabs],
    // Chacun la sienne, prise dans la réserve : une nouvelle démo a la sienne sans qu'on écrive rien.
    note: data.excel.notes[i % data.excel.notes.length]!,
  };
};
/** Une feuille vide : celle d'une démo qu'on n'a pas encore. */
const BLANK: Sheet = { w: 376, h: 450, words: [], blocks: [], cols: [], rows: [] };
/** Dessine l'Excel d'un rang sur toute la page. `ink` : aussi ses mots en lettres de lumière, pour qu'il devienne l'appli. */
function paint(rank: number, leaf: Leaf, ink = false) {
  const i = turnOf(rank);
  const demo = ready[i];
  const shot = demo ? frame.shot(demo) : BLANK;
  const [W, H] = [root.clientWidth, pass!.full];
  const phone = W < 700;
  const [band, formula, letters, tabs, left] = [56, 28, 24, 32, phone ? 26 : 40];
  const top = band + formula + letters + (phone ? 21 : 42);
  const end = H - tabs;
  const [x0, y0] = origin(shot);
  const kx = (W - left) / (shot.w - x0);
  const ky = Math.max(kx * 0.55, Math.min(kx * 1.12, (end - top) / (shot.h - y0)));
  if (ink) leaf.ink = document.createElement("canvas");
  leaf.pieces = draw(leaf.sheet, shot, { W, H, x: left - x0 * kx, y: top - y0 * ky, kx, ky, end, band, formula, letters, left, tabs }, labels(i, demo), leaf.ink);
  if (!demo) void load(i).then(() => book.has(leaf) && paint(rank, leaf)).catch(() => {});
}
const book = new Book($("before").firstElementChild as HTMLElement, paint);
/** De quoi envoyer ses cases dans l'appli, maintenant qu'elle est derrière lui. */
function cells(rank: number, open = false) {
  const leaf = book.leaf(rank);
  // Celles d'une métamorphose finie ont rendu leur encre.
  if (!leaf.ink?.width) paint(rank, leaf, true);
  const shot = frame.shot();
  const app = at(place);
  return new Morph(
    { canvas: $("fly"), W: root.clientWidth, H: Math.ceil(stage.clientHeight), sheet: leaf.sheet, ink: leaf.ink!, photo: frame.photo, app: { w: shot.w, x: app.x + frame.left, y: app.y, k: frame.scale }, seen: [app.x, app.y, app.w, app.h], pieces: leaf.pieces },
    open,
  );
}
/** Pose l'Excel d'un rang : déjà descendu, ou, si `open`, encore replié en haut. */
function hang(rank: number, open: boolean) {
  pass?.land();
  // Il s'arrête juste au-dessus des métiers, et de la barre : ce qu'on peut toucher reste toujours là.
  const full = Math.ceil(Math.min(at(trades).y - 12, at(stage.querySelector(".shell")!).y - 30));
  pass = new Pass({ paper: $("before"), light: $("light"), name, full, room: stage.clientHeight, open, gone: () => book.clear() });
  book.turn(rank);
  return pass;
}

/** Une autre démo arrive : son Excel descend sur la page, l'idée s'écrit dans la barre, et la lumière remonte. */
async function change(i: number, asked: boolean) {
  const mine = ++turn;
  const cut = () => mine !== turn;
  const quick = pushed;
  hurried = pushed = false;
  [coming, wanted] = [i, undefined];
  mark(i);
  try {
    const demo = await load(i);
    if (cut()) return;
    if (calm.matches) {
      if (!(await frame.open(demo))) return;
      shown = i;
      voice.say(i);
      return bar.about(demo.trade);
    }
    // Plus de réseau : on le sait tout de suite, et l'Excel ne descend pas pour rien.
    await Promise.race([frame.fetch(demo), wait(80)]);
    if (cut()) return;
    const tell = async () => cut() || bar.tell(data.demos[i]!.idea, () => quick || hurried || cut());
    let told: Promise<unknown>;
    if (pass?.busy && pass.at > 20) {
      // Il est déjà là : on l'a poussé, ou tiré, ou l'on a changé d'avis. Seules ses données changent.
      told = tell();
      await Promise.all([pass.fall(), book.sweep(ring.near(i, book.at))]);
    } else {
      told = wait(asked ? 200 : 460).then(tell);
      await hang(ring.near(i, ring.at), true).fall(asked ? 640 : 1000);
    }
    if (cut() || !(await frame.open(demo))) return;
    shown = i;
    bar.about(demo.trade);
    if (pass!.busy) (pass!.morph?.end(), (pass!.morph = cells(book.at)));
    await told;
    if (!cut()) await pass!.rise(hurried ? 360 : quick ? 1150 : 2300);
  } finally {
    // Même si elle n'arrive pas, l'Excel remonte, sur la démo d'avant.
    if (!cut() && pass?.busy) await pass.rise(900);
    if (!cut()) (bar.hush(), (coming = undefined));
  }
  void load((i + 1) % names.length).then((next) => frame.fetch(next)).catch(() => {});
}

// ---------- Pousser de côté ----------

/**
 * Le visiteur pousse la rangée, la fenêtre, ou l'Excel. `home` : le rang de l'appli qu'il quitte ; `side` : de quel côté il va ;
 * `low` : où en était l'Excel ; `far` : il tombe jusqu'en bas, quoi qu'il arrive. `way` : ce que suivent ses données ; `lag` : ce
 * qu'il leur reste de retard, quand cela change.
 */
let push: { home: number; side: Side; low: number; far: boolean; way?: Way; lag: number; then: number } | undefined;
type Side = -1 | 1;
type Way = Side | "stuck" | "free";
/** Ce que l'Excel est descendu, selon le chemin fait vers le métier d'à côté : à mi-chemin, il est presque en bas. */
const drop = (by: number) => ((by = Math.min(1, Math.abs(by) / 0.6)), by * by * (3 - 2 * by));
/** Chaque Excel a son cran : il reste en place tant qu'on est près de lui, et la lumière passe vite de l'un à l'autre. */
const notch = (at: number) => at - Math.sin(2 * Math.PI * at) / (2 * Math.PI);

ring.grabbed = () => {
  // Il en venait un pour une autre appli : il finit de tomber.
  const far = !!pass?.coming;
  interrupt();
  grip();
  frame.hold(true);
  // Tous les Excel, qui ne pèsent presque rien ; les images viendront quand on saura laquelle.
  names.forEach((_, i) => void load(i).catch(() => {}));
  push = { home: ring.near(shown, ring.at), side: 1, low: pass?.busy ? pass.at / pass.full : 0, far, lag: 0, then: performance.now() };
  if (!calm.matches) requestAnimationFrame(lead);
};
function lead(now: number) {
  if (!push) return;
  requestAnimationFrame(lead);
  const rank = ring.at;
  light(turnOf(Math.round(rank)));
  const by = rank - push.home;
  push.far ||= Math.abs(by) >= 1;
  // Revenu là d'où il est parti, un doigt tremble : on ne change pas de côté pour si peu.
  if (Math.abs(by) > (pass?.busy ? 0.06 : 0.01)) push.side = by < 0 ? -1 : 1;
  if (!pass?.busy) {
    if (Math.abs(by) < 0.01) return;
    hang(push.far ? Math.round(rank) : push.home + push.side, true);
    push.low = 0;
  }
  pass!.follow(push.far ? 1 : push.low + (1 - push.low) * drop(by));
  // Il arrive avec les données du voisin ; une fois en bas, elles suivent le doigt, d'un métier à l'autre.
  const goal = (way: Way) => (way === "stuck" ? rank : way === "free" ? notch(rank) : push!.home + way);
  const way = !push.far && !pass!.morph ? push.side : ring.stuck ? "stuck" : "free";
  if (way !== push.way) push.lag += (push.way === undefined ? book.at : goal(push.way)) - goal(way);
  push.lag *= Math.exp((push.then - now) / 80);
  [push.way, push.then] = [way, now];
  book.turn(goal(way) + (Math.abs(push.lag) < 0.002 ? 0 : push.lag));
}
ring.heading = (i) => void load(i).then((demo) => frame.fetch(demo)).catch(() => {});
ring.settled = async (i) => {
  const mine = grips;
  const same = i === shown && !push!.far;
  push = undefined;
  light(i);
  if (same) {
    // Il n'a fait qu'essayer : l'Excel remonte, et le film reprend là où il en était.
    await pass?.rise(700);
    if (mine === grips) frame.hold(false);
  } else {
    [wanted, pushed] = [i, true];
    frame.stop();
  }
  release(mine);
};

// ---------- La boucle ----------

async function live() {
  await arrive();
  for (;;) {
    if (hand) {
      await hand.over;
      continue;
    }
    if (wanted === undefined) await frame.play();
    // À la fin d'un film, la démo suivante, toujours ; on attend seulement que le visiteur ait fini d'écrire, ou qu'il revienne, ou
    // que ses doigts aient quitté la rangée depuis un moment.
    while (wanted === undefined && !hand && (bar.taken || document.hidden || ring.held || performance.now() - ring.touched < 2600)) await wait(250);
    if (hand) continue;
    if (wanted === undefined && (names.length < 2 || calm.matches)) {
      await wait(400);
      continue;
    }
    await go(wanted ?? turnOf(shown + 1), wanted !== undefined);
  }
}
/** Si elle ne vient pas : celle d'après ; ou, si c'est le visiteur qui l'a demandée, on reste sur celle qu'on voit. */
async function go(i: number, asked: boolean) {
  for (let n = 0; n < names.length; n++) {
    try {
      return await change(turnOf(i + n), asked);
    } catch (e) {
      console.error(e);
      if (hand || wanted !== undefined) return;
      mark(shown);
      if (asked) return;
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
    const mine = ++turn;
    const cut = () => mine !== turn;
    coming = 0;
    hang(0, false);
    // Un instant pour la police : le logo et la barre n'ont pas à changer d'allure sous les yeux.
    await Promise.race([document.fonts?.ready, wait(400)]);
    const told = bar.tell(data.demos[0]!.idea, () => hurried || cut());
    root.classList.add("ready");
    // Les cases ont besoin de la première image pour savoir ce qu'elles deviennent.
    await Promise.race([here, wait(6000)]);
    if (!cut() && pass!.busy) pass!.morph = cells(0);
    await told;
    if (!cut()) await pass!.rise(hurried ? 360 : 2500);
    if (!cut()) (bar.hush(), (coming = undefined));
  }
  if (names.length > 1) void load(1).then((next) => frame.fetch(next)).catch(() => {});
  // Son image n'est pas venue : on n'attend pas devant une fenêtre vide.
  if (!(await here) && !hand) wanted ??= turnOf(1);
  // Les autres, une fois le film bien parti.
  if (!thrifty()) window.setTimeout(gather, 2500);
}
/** Toutes les premières images, l'une après l'autre, les plus proches d'abord : l'Excel n'attendra pas ce qu'il devient. */
async function gather() {
  const far = (i: number) => Math.abs(ring.near(i, shown) - shown);
  for (const i of names.map((_, i) => i).sort((a, b) => far(a) - far(b))) await load(i).then((demo) => frame.get(demo).ready).catch(() => {});
}

// ---------- Les gestes ----------

names.forEach((b, i) => b.addEventListener("click", () => pick(i)));

// La fenêtre, et l'Excel quand il est devant : les pousser de côté mène au métier voisin ; les toucher arrête le film, ou le
// reprend, ou presse ce qui arrive.
for (const el of [place, $("before")]) {
  el.addEventListener("pointerdown", (e) => ring.press(e, el.clientWidth, () => (pass?.busy ? hurry() : frame.toggle())));
  el.addEventListener("wheel", (e) => ring.wheel(e, el.clientWidth), { passive: false });
}
addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest("textarea, a, summary")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") (e.preventDefault(), ring.turn(e.key === "ArrowRight" ? 1 : -1));
  else if (e.key === " " && !(e.target as Element).closest("button")) (e.preventDefault(), pass?.busy ? hurry() : frame.toggle());
});
// Pressé ? Toucher la page ailleurs, ou une touche : on abrège.
for (const type of ["pointerdown", "keydown", "wheel"])
  addEventListener(type, (e) => ring.held || e.defaultPrevented || name.contains(e.target as Node) || hurry(), { passive: true });

// Tirer le nom : l'Excel revient sous le doigt ; on lâche, la lumière remonte. Tiré à fond, ou simplement touché : le suivant.
name.addEventListener("mousedown", (e) => e.preventDefault());
name.addEventListener("pointerdown", (e) => {
  if (e.button || calm.matches || !frame.photo || push) return;
  // L'Excel descend : il se presse, et le nom répondra juste après.
  if (pass?.busy && !pass.loose) return hurry();
  interrupt();
  const mine = grip();
  if (!pass?.busy) {
    frame.rewind();
    const rank = ring.near(shown, ring.at);
    hang(rank, true).morph = cells(rank, true);
  }
  pass!.hold(e, () => ((wanted = turnOf(shown + 1)), release(mine), true));
  void pass!.rest().then(() => release(mine));
});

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
