/**
 * L'accueil. Un Excel couvre la page (pass.ts) ; une idée s'écrit dans la barre, sous lui (bar.ts) ; la lumière en part, remonte,
 * et chacune de ses cases va se poser dans l'appli qu'il devient (morph.ts) : l'une de nos vraies démos, dont le film se joue alors
 * (frame.ts), pendant qu'un client prend la parole (voice.ts). Puis l'Excel suivant descend. Le visiteur regarde ; il peut toucher
 * un métier, tirer lui-même le nom, dans les deux sens, ou écrire son idée : un Excel arrive. Il peut aussi feuilleter, en poussant
 * la rangée (ring.ts) ou la fenêtre : les applis passent sous son doigt, celle où il s'arrête joue son film, et aucun Excel ne
 * vient se mettre devant.
 *
 * Tout tient dans une boucle : un film, une démo, un film, une démo. Ce que fait le visiteur n'y change que deux choses : la démo
 * qui vient, et le moment où elle vient. Avec « réduire les animations », rien ne bouge sans qu'on le demande.
 */
import { Bar } from "./bar";
import { draw, origin, type Labels } from "./excel";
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

/** Celles qui sont là : on peut les feuilleter. */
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
/** Celle qu'on verra bientôt : deux flèches de suite, c'est deux démos plus loin. */
const next = () => wanted ?? coming ?? shown;
/** On a demandé quelque chose : ce qui est en train d'arriver se presse. */
let hurried = false;
let pass: Pass | undefined;
const step = (n: number) => (next() + n + names.length) % names.length;

function pick(i: number) {
  // On feuillette encore : dès que c'est posé.
  if (flip) return void flip.over.then(() => pick(i));
  wanted = i;
  mark(i);
  hurried = true;
  pass?.finish();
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
  // On feuillette : dès qu'un autre métier s'allume, il ne parle plus. Et ce qui change derrière l'Excel ne se voit pas.
  voice.say(seconds < HEARD || lit !== shown ? undefined : shown, !!pass?.busy && pass.at > y + h);
};
// Sans film, on reste devant une image : le temps qu'il faut pour lire l'avis.
if (!voice.empty) frame.linger = 9000;

// ---------- L'Excel devient l'appli ----------

const labels = (i: number, demo: Demo): Labels => ({
  file: data.excel.files[i % data.excel.files.length]!.replace("{t}", demo.title).replace("{y}", String(new Date().getFullYear())),
  title: demo.title,
  tabs: demo.tabs.includes(demo.title) ? demo.tabs : [demo.title, ...demo.tabs],
  notes: data.excel.notes,
});
const sheet = $<HTMLCanvasElement>("sheet");
const at = (el: Element) => {
  const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
  return { x: b.x - a.x, y: b.y - a.y, w: b.width, h: b.height };
};
/** Dessine l'Excel d'une démo sur toute la page. Rend de quoi envoyer ses cases dans l'appli, une fois qu'elle est derrière. */
function write(i: number, demo: Demo, full: number) {
  const W = root.clientWidth;
  const shot = frame.shot(demo);
  const phone = W < 700;
  const [band, formula, letters, tabs, left] = [56, 28, 24, 32, phone ? 26 : 40];
  const top = band + formula + letters + (phone ? 21 : 42);
  const end = full - tabs;
  const [x0, y0] = origin(shot);
  const kx = (W - left) / (shot.w - x0);
  const ky = Math.max(kx * 0.55, Math.min(kx * 1.12, (end - top) / (shot.h - y0)));
  const ink = document.createElement("canvas");
  const pieces = draw(sheet, shot, { W, H: full, x: left - x0 * kx, y: top - y0 * ky, kx, ky, end, band, formula, letters, left, tabs }, labels(i, demo), ink);
  return (open = false) => {
    const app = at(place);
    return new Morph({ canvas: $("fly"), W, H: Math.ceil(stage.clientHeight), sheet, ink, photo: frame.photo, app: { w: shot.w, x: app.x + frame.left, y: app.y, k: frame.scale }, seen: [app.x, app.y, app.w, app.h], pieces }, open);
  };
}
/** Pose l'Excel d'une démo : déjà descendu, ou, si `open`, encore replié en haut. */
function hang(i: number, demo: Demo, open: boolean) {
  pass?.land();
  // Il s'arrête au-dessus de la barre, de quoi y laisser le nom, qui en porte le bord : rien ne passe derrière elle.
  const full = Math.round(at(stage.querySelector(".shell")!).y - 30);
  const cells = write(i, demo, full);
  pass = new Pass({ paper: $("before"), light: $("light"), name, full, room: stage.clientHeight, open, folds: [{ el: trades, line: at(trades).y - 6, dy: 16 }] });
  return cells;
}
/** Sur la même feuille, d'autres données : celles d'avant s'effacent. */
function turn(i: number, demo: Demo, full: number) {
  const old = sheet.cloneNode() as HTMLCanvasElement;
  old.id = "";
  old.getContext("2d")?.drawImage(sheet, 0, 0);
  sheet.after(old);
  pass!.morph?.end();
  pass!.morph = undefined;
  const gone = () => ((old.width = 0), old.remove());
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease", fill: "forwards" }).finished.then(gone, gone);
  return write(i, demo, full);
}

/** Pressé ? Toucher l'écran, ou une touche : on abrège. */
function hasten() {
  const off = new AbortController();
  for (const type of ["pointerdown", "keydown", "wheel"])
    addEventListener(type, (e) => name.contains(e.target as Node) || ((hurried = true), pass?.finish()), { signal: off.signal, passive: true });
  return () => off.abort();
}
/** Une autre démo arrive : son Excel descend sur la page, l'idée s'écrit dans la barre, et la lumière remonte. */
async function change(i: number, asked: boolean) {
  hurried = false;
  [coming, wanted] = [i, undefined];
  mark(i);
  const rest = hasten();
  try {
    const demo = await load(i);
    if (flip) return;
    if (calm.matches) {
      await frame.open(demo);
      shown = i;
      voice.say(i);
      return bar.about(demo.trade);
    }
    // Plus de réseau : on le sait tout de suite, et l'Excel ne descend pas pour rien.
    await Promise.race([frame.fetch(demo), wait(80)]);
    if (flip) return;
    const tell = async () => flip || bar.tell(data.demos[i]!.idea, () => hurried);
    let cells: ReturnType<typeof write>;
    let told: Promise<unknown>;
    if (pass?.busy && pass.at > 20) {
      // Le visiteur a tiré l'Excel d'avant jusqu'en bas.
      await pass.fall();
      if (!pass.busy) return;
      cells = turn(i, demo, pass.full);
      told = tell();
    } else {
      cells = hang(i, demo, true);
      told = wait(asked ? 200 : 460).then(tell);
      await pass!.fall(asked ? 640 : 1000);
      // Le visiteur s'est mis à feuilleter pendant qu'il descendait : il est remonté, et ne reviendra pas de sitôt.
      if (flip && !pass!.busy) return;
    }
    await frame.open(demo);
    shown = i;
    bar.about(demo.trade);
    if (pass!.busy) pass!.morph = cells();
    await told;
    await pass!.rise(hurried ? 360 : 2300);
  } finally {
    // Même si elle n'arrive pas, l'Excel remonte, sur la démo d'avant ; sauf si on vient de le tirer pour voir la suivante.
    if (pass?.busy && !pulled?.next) await pass.rise(900);
    rest();
    bar.hush();
    coming = undefined;
  }
  void load((i + 1) % names.length).then((next) => frame.fetch(next)).catch(() => {});
}

// ---------- Feuilleter ----------

/**
 * Le visiteur pousse la rangée, ou la fenêtre : les applis passent sous son doigt, et la boucle l'attend. `to` : là où il s'est
 * arrêté. `lag` : ce que la fenêtre avait de retard sur la rangée, quand il s'en est saisi au milieu d'un passage.
 */
let flip: { over: Promise<void>; free: () => void; to?: number; lag?: number; since: number; landing?: number } | undefined;
/** Combien de fois il s'est arrêté sur une autre appli : le film à jouer n'est plus le même. */
let flips = 0;
const leafed = () => flip?.over;

ring.grabbed = () => {
  if (flip) return void ([flip.to, flip.landing] = [undefined, undefined]);
  let free = () => {};
  flip = { over: new Promise<void>((r) => (free = r)), free, since: 0 };
  // L'Excel s'efface devant le doigt : il remonte, qu'il ait été en train de descendre ou de partir.
  hurried = true;
  pass?.back();
  frame.hold(true);
  void gather();
  requestAnimationFrame(leaf);
};
ring.heading = (i) => void load(i).then((demo) => frame.fetch(demo)).catch(() => {});
ring.settled = (i) => flip && (flip.to = i);

const turnOf = (rank: number) => ((rank % names.length) + names.length) % names.length;
/** Chaque appli a son cran : elle reste en place tant qu'on est près d'elle, et l'on passe vite de l'une à l'autre. */
const notch = (at: number) => at - Math.sin(2 * Math.PI * at) / (2 * Math.PI);
function leaf(now: number) {
  if (!flip) return;
  requestAnimationFrame(leaf);
  light(turnOf(Math.round(ring.at)));
  if (pass?.busy) return;
  const at = ring.direct ? ring.at : notch(ring.at);
  if (flip.lag === undefined) [flip.lag, flip.since] = [at - ring.near(shown, at), now];
  const lag = flip.lag * Math.exp((flip.since - now) / 90);
  frame.flip(Math.abs(lag) < 0.002 ? at : at - lag, (rank) => ready[turnOf(rank)]);
  if (flip.to !== undefined && flip.landing !== flip.to && Math.abs(lag) < 0.002) void land(flip, (flip.landing = flip.to));
}
/** Il s'est arrêté : c'est elle qu'on regarde, et son film part. Revenu sans l'avoir quittée des yeux, il reprend le film où il en était. */
async function land(mine: NonNullable<typeof flip>, i: number) {
  try {
    const demo = await load(i);
    await frame.fetch(demo);
    if (mine.to !== i) return;
    if (i !== shown || frame.gone) {
      await frame.open(demo);
      shown = i;
      flips++;
      if (calm.matches) voice.say(i);
      bar.about(demo.trade);
    }
  } catch (e) {
    console.error(e);
    if (mine.to !== i) return;
    // Elle n'arrive pas : on revient à celle d'avant.
    if (i !== shown) return ring.turn(Math.round(ring.near(shown, ring.at) - ring.at));
  }
  light(shown);
  flip = undefined;
  frame.hold(false);
  mine.free();
  void load(step(1)).then((next) => frame.fetch(next)).catch(() => {});
}
/** Toutes les premières images, les plus proches d'abord : on les feuillette sans attendre. */
let gathered: Promise<void> | undefined;
const gather = () =>
  (gathered ??= (async () => {
    const near = names.map((_, i) => i).sort((a, b) => Math.abs(ring.near(a, shown) - shown) - Math.abs(ring.near(b, shown) - shown));
    const fetched = await Promise.all(near.map((i) => load(i).then((demo) => frame.get(demo).ready).then(() => true, () => false)));
    if (fetched.includes(false)) gathered = undefined;
  })());

// ---------- La boucle ----------

/** On tire le nom : la boucle attend qu'on le lâche. `next` : tiré à fond, ou touché, il amène la suivante. */
let pulled: { over: Promise<void>; free: () => void; next: boolean } | undefined;

async function live() {
  await arrive();
  for (;;) {
    if (flip) {
      await leafed();
      continue;
    }
    const film = flips;
    if (!pulled && wanted === undefined) await frame.play();
    await leafed();
    if (flips !== film) continue;
    if (pulled) {
      const pull = pulled;
      await pull.over;
      pulled = undefined;
      if (!pull.next && wanted === undefined) continue;
      if (pull.next) {
        await go(step(wanted === undefined ? 1 : 0));
        continue;
      }
    }
    // À la fin d'un film, la démo suivante, toujours ; on attend seulement que le visiteur ait fini d'écrire, ou qu'il revienne, ou
    // que ses doigts aient quitté la rangée depuis un moment.
    while (wanted === undefined && !pulled && !flip && (bar.taken || document.hidden || ring.held || performance.now() - ring.touched < 2600)) await wait(250);
    if (pulled || flip) continue;
    if (wanted === undefined && (names.length < 2 || calm.matches)) {
      await wait(400);
      continue;
    }
    await go(step(wanted === undefined ? 1 : 0));
  }
}
/** Si elle ne vient pas : celle d'après ; ou, si c'est le visiteur qui l'a demandée, on reste sur celle qu'on voit. */
async function go(i: number) {
  const asked = wanted !== undefined;
  for (let n = 0; n < names.length; n++) {
    try {
      return await change((i + n) % names.length, asked);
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
    const cells = hang(0, demo, false);
    // Un instant pour la police : le logo et la barre n'ont pas à changer d'allure sous les yeux.
    await Promise.race([document.fonts?.ready, wait(400)]);
    const told = bar.tell(data.demos[0]!.idea, () => hurried);
    root.classList.add("ready");
    // Les cases ont besoin de la première image pour savoir ce qu'elles deviennent.
    await Promise.race([here, wait(6000)]);
    if (pass!.busy) pass!.morph = cells();
    await told;
    await pass!.rise(hurried ? 360 : 2500);
    rest();
    bar.hush();
  }
  if (names.length > 1) void load(1).then((next) => frame.fetch(next)).catch(() => {});
  // Son image n'est pas venue : on n'attend pas devant une fenêtre vide.
  if (!(await here)) wanted ??= step(1);
  // Les autres premières images, une fois le film bien parti.
  if (!thrifty()) window.setTimeout(gather, 2500);
}

// ---------- Les gestes ----------

names.forEach((b, i) => b.addEventListener("click", () => pick(i)));

// La fenêtre : la pousser de côté la feuillette, une appli à la fois ; la toucher arrête le film, ou le reprend.
place.addEventListener("pointerdown", (e) => ring.press(e, place.clientWidth, () => pass?.busy || frame.toggle()));
place.addEventListener("wheel", (e) => ring.wheel(e, place.clientWidth), { passive: false });
addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest("textarea, a, summary")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") (e.preventDefault(), ring.turn(e.key === "ArrowRight" ? 1 : -1));
  else if (e.key === " " && !(e.target as Element).closest("button")) (e.preventDefault(), frame.toggle());
});

// Tirer le nom : l'Excel revient sous le doigt ; on lâche, la lumière remonte. Tiré à fond, ou simplement touché : le suivant.
name.addEventListener("mousedown", (e) => e.preventDefault());
name.addEventListener("pointerdown", async (e) => {
  if (e.button || calm.matches || !frame.photo || flip) return;
  // L'Excel descend : il se presse, et le nom répondra juste après.
  if (pass?.busy && !pass.loose) return void ((hurried = true), pass.finish());
  if (!pulled) {
    let free = () => {};
    pulled = { over: new Promise<void>((r) => (free = r)), free, next: false };
  }
  const mine = pulled;
  if (!pass?.busy) {
    frame.rewind();
    const cells = hang(shown, frame.demo, true);
    pass!.morph = cells(true);
  }
  const now = pass!;
  now.hold(e, () => ((mine.next = true), mine.free(), true));
  void now.rest().then(mine.free);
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
