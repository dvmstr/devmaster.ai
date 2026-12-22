/**
 * L'accueil : un petit film joué dans le mur (wall.ts), puis le trou attend ce que le visiteur va y écrire.
 *
 *   1 le besoin     le mur est complet, une touche tombe ; deux besoins de deux clients s'écrivent dans le trou
 *   2 le logiciel   la touche s'enfonce, la vague part, le logiciel de ce client sort du mur ; puis ceux de deux autres
 *   3 l'essai       un doigt touche l'écran, et le logiciel répond
 *   4 la suite      d'autres touches s'allument autour : le logiciel grandit
 *   5 à vous        le trou se rouvre
 *   6 envoyer       le bouton du visiteur entre dans le mur : noir, puis toute la lumière repart de lui
 *
 * Chaque scène fixe des poses (où va chaque touche, où va l'œil) ; des ressorts y mènent. On peut donc sauter d'une
 * scène à l'autre à tout moment. Sans WebGL, sans animations ou sans script, tous les textes et tous les liens restent.
 */
import { H0, Wall, type Key, type View } from "./wall";

interface Demo {
  slug: string;
  need: string;
  legend: string;
  line: string;
  grow: string[];
  /** Où le doigt touche la première capture (parts de sa largeur et de sa hauteur) : ordinateur, téléphone. */
  tap: { d: [number, number]; m: [number, number] };
}
interface Data {
  demos: Demo[];
  ideas: string[];
  empty: string;
  write: string;
  message: string;
  send: string;
  mailto: string;
}
type Scene = 1 | 2 | 3 | 4 | 5 | 6;
type Cue = [at: number, act: () => void];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const all = (selector: string) => [...stage.querySelectorAll<HTMLElement>(selector)];
const key = $("key");
const input = $<HTMLInputElement>("need");
const legend = $("legend");
const send = $<HTMLAnchorElement>("send");
const steps = all("#steps button");
const grown = all("#grow li");
const after = all("#after > *");
const figures = all("figure");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Téléphone, ou tablette debout : la même condition que dans la feuille de style. */
const tall = matchMedia("(max-width: 1100px) and (max-aspect-ratio: 9/10)");
const wall = new Wall($<HTMLCanvasElement>("wall"));
/** iPhone : la barre du navigateur flotte en bas de l'écran, et le mur peut continuer dessous. */
const iphone = CSS.supports("-webkit-touch-callout", "none") && CSS.supports("overflow", "clip") && screen.width < 500;

// ---------- Ressorts ----------

/** Mène des nombres vers leur cible, sans à-coup, quelle que soit leur vitesse du moment. */
class Mover<T extends object> {
  private v: Record<string, number> = {};
  private to: Record<string, [goal: number, k: number, z: number]> = {};
  constructor(readonly on: T) {}
  /** `k` : raideur (pulsation au carré) ; `z` : amortissement, 1 sans rebond. */
  go(to: Partial<T>, k = 90, z = 1) {
    if (calm.matches) return this.set(to);
    for (const [name, value] of Object.entries(to)) this.to[name] = [value as number, k, z];
    return this;
  }
  set(to: Partial<T>) {
    Object.assign(this.on, to);
    for (const name of Object.keys(to)) (delete this.to[name], (this.v[name] = 0));
    return this;
  }
  step(dt: number) {
    let moving = false;
    const on = this.on as Record<string, number>;
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (const [name, [goal, k, z]] of Object.entries(this.to)) {
        const v = (this.v[name] ?? 0) + (k * (goal - on[name]!) - 2 * z * Math.sqrt(k) * (this.v[name] ?? 0)) * h;
        this.v[name] = v;
        on[name] = on[name]! + v * h;
        if (Math.abs(v) < 1e-3 && Math.abs(goal - on[name]!) < 1e-4) (delete this.to[name], (on[name] = goal), (this.v[name] = 0));
        else moving = true;
      }
    }
    return moving;
  }
}

/** Sous le sol : la touche n'existe pas. */
const GONE = 0.02;
const blank = (over: Partial<Key> = {}): Key => ({ x: 0, y: 0, w: 1, d: 0.5, z: GONE, slope: 0, radius: 0.22, light: 0, beam: 0, grow: 0, screen: 0, ...over });
/** La touche du film, puis celle du visiteur. */
const hero = new Mover(blank({ z: H0 }));
/** Sur téléphone, le métier du client est gravé sur une touche, sous l'écran. */
const plate = new Mover(blank());
/** Blanche : la seule qui envoie. */
const go = new Mover(blank({ radius: 0.33 }));
const marks = steps.map(() => new Mover(blank({ z: H0 })));
const buds = grown.map(() => new Mover(blank({ radius: 0.28 })));
const pair = after.map(() => new Mover(blank()));
const eye = new Mover<View>(wall.view);
/** L'œil suit un peu la main : le mur a une épaisseur. */
const lean = new Mover({ x: 0, y: 0 });
const power = new Mover({ on: 0 });
const movers = [hero, plate, go, ...marks, ...buds, ...pair, eye, lean, power];
wall.keys = [hero, plate, go, ...marks, ...buds, ...pair].map((m) => m.on);

// ---------- Mise en page : où sont les choses, à cette taille d'écran ----------

interface Plan {
  phone: boolean;
  /** Y a-t-il la place pour les repères du film ? */
  steps: boolean;
  /** Pixels par case, à la distance de la touche. */
  unit: number;
  hole: Partial<Key>;
  screen: Partial<Key>;
  /** L'œil : au repos, devant le logiciel, plus près, puis à l'envoi (les touches d'envoi sont dessous). */
  rest: Partial<View>;
  show: Partial<View>;
  close: Partial<View>;
  sent: Partial<View>;
  /** Taille de la page posée sur l'écran du logiciel. */
  size: [number, number];
  /** Rangée des repères. */
  row: number;
}
let plan!: Plan;
/** La page, et ce dont le mur la dépasse en bas. */
let W = 0;
let H = 0;
let below = 0;
let demo: Demo | undefined;

function layout() {
  const view = { ...wall.view };
  W = stage.clientWidth;
  H = stage.clientHeight;
  const phone = tall.matches;
  below = iphone && phone ? Math.max(0, outerHeight - H) : 0;
  wall.width = W;
  wall.height = H;
  // Clavier d'un téléphone ouvert : la page se resserre dans ce qui reste visible (Safari peut l'avoir fait glisser).
  const vv = window.visualViewport;
  const seen = vv ? Math.min(H, vv.height) : H;
  const typing = document.activeElement === input && seen < H * 0.8;
  root.classList.toggle("typing", typing);
  stage.style.translate = typing && vv!.pageTop > 1 ? `0 ${Math.round(vv!.pageTop)}px` : "";
  const steps = H >= (phone ? 600 : 520);
  stage.classList.toggle("short", !steps);
  const w = phone ? 3 : 5;
  const unit = (phone ? Math.min(0.84 * W, 0.52 * H) : Math.min(0.44 * W, 0.72 * H)) / (2 * w);
  const focal = 2.4;
  const dist = (focal * H) / unit;
  const at = typing ? Math.max(0.3, (seen - 1.7 * unit) / H) : phone ? 0.6 : steps ? 0.685 : 0.7;
  const rest: Partial<View> = { el: phone ? 46 : 42, focal, dist, tx: 0, ty: 0, sx: 0, sy: 0.5 - at, blur: 0.018, fog: phone ? 0.115 : 0.125 };
  const show = phone ? { ...rest, sy: 0.48 - at } : rest;
  // L'écran commence devant la touche et monte aussi haut que les phrases le permettent.
  Object.assign(wall.view, show);
  const top = stage.getBoundingClientRect().top;
  const under = Math.max(...[2, 3].map((n) => stage.querySelector(`[data-beat="${n}"]`)!.getBoundingClientRect().bottom - top)) + (phone ? 12 : 18);
  let screen: Partial<Key> = {};
  const front = phone || !steps ? 2 : 3;
  for (let back = 6; back > 0; back--) {
    const d = (back + front) / 2;
    screen = { x: 0, w: phone ? 3 : 7, d, y: (back - front) / 2, slope: 0.39, z: H0 + 0.2 + 0.39 * d, radius: 0.42 };
    if (wall.corners({ ...blank(), ...screen })[0][1] >= under && (phone || d <= 4)) break;
  }
  Object.assign(wall.view, rest);
  // Les repères : une rangée en bas du mur, toujours sous la plaque du logiciel.
  const row = Math.min(-3.5, Math.round(wall.locate(W / 2, H * (phone ? 0.825 : 0.885))[1] - 0.5) + 0.5);
  Object.assign(wall.view, view);
  const across = Math.round(screen.w! * 2 * unit * (phone ? 1.12 : 1.3));
  plan = {
    phone,
    steps,
    unit,
    hole: { x: 0, y: 0, w, d: 1, slope: 0, radius: 0.33 },
    screen,
    rest,
    show,
    close: phone ? show : { ...rest, dist: dist * 0.93 },
    sent: { ...rest, sy: 0.5 - (phone ? 0.5 : 0.58) },
    size: [across, Math.round((across * screen.d! * Math.hypot(1, screen.slope!)) / screen.w!)],
    row,
  };
  plate.set({ y: -2.5, w: 3 });
  go.set({ y: -3, w: 3, d: 1 });
  pair.forEach((m, i) => m.set({ x: i ? 1.5 : -1.5, y: -4.5, w: 1.5 }));
}

/** Donne sa taille à l'image du mur. */
function paint() {
  $("wall").style.height = `${H + below}px`;
  wall.resize(W, H, scale, below);
}

/** Les quatre repères. Sur téléphone, celui de la scène s'élargit pour dire son nom ; à l'envoi, ils s'effacent. */
function placeSteps(now = false) {
  const { phone, row } = plan;
  const none = !plan.steps || scene === 6;
  const wide = marks.map((_, i) => (!phone ? 1.5 : scene === i + 1 ? 1.5 : 0.5));
  let left = -wide.reduce((a, b) => a + b, 0);
  marks.forEach((m, i) => {
    const w = wide[i]!;
    const to = { x: left + w, w };
    left += 2 * w;
    m.set({ y: row });
    if (now) m.set(to);
    else m.go(to, 120);
    const on = scene === i + 1;
    m.go({ z: none ? GONE : H0 + (on ? 0.12 : 0.03), light: on && !none ? 0.3 : 0 }, 80);
  });
}

/** Les touches de la scène 4 : la première est celle du client, les autres s'ajoutent. */
const spots = (): [x: number, y: number, w: number, d: number][] =>
  plan.phone
    ? [[-1.5, 1.5], [1.5, 1.5], [-1.5, 0.5], [1.5, 0.5], [-1.5, -0.5], [1.5, -0.5], [-1.5, -1.5]].map(([x, y]) => [x!, y!, 1.5, 0.5])
    : [[0, 1], [-4, 1], [4, 1], [-4, 3], [0, 3], [4, 3], [0, -1]].map(([x, y]) => [x!, y!, 2, 1]);

// ---------- Ce qui est écrit sur la touche ----------

let scene: Scene = 1;
let playing = false;
/** Le visiteur a choisi ce qu'il regarde : rien ne s'enchaînera de soi-même. */
let paused = false;
let clock = 0;
/** Ce qui doit encore se passer dans cette scène. */
let cues: Cue[] = [];
let typed = "";
/** Un texte en train de s'écrire (ou de s'effacer), et la hauteur que prend la touche à mesure. */
let writing: { text: string; from: number; pace: number; back: boolean; rise: number } | null = null;
let idle = 0;

type Mode = "off" | "ghost" | "lit";
function label(text: string, mode: Mode) {
  if (text !== typed) legend.textContent = typed = text;
  key.dataset.mode = mode;
  fitLabel();
}

/** Le texte tient toujours sur la touche : une ligne, ou deux quand elle deviendrait trop petite. */
function fitLabel() {
  const [w, h] = [key.offsetWidth, key.offsetHeight];
  if (!w) return;
  // Au bout de la touche, le bouton « Entrée » prend sa place.
  const room = key.classList.contains("full") ? w - 1.02 * h : w * 0.86;
  const fit = (size: number) => (legend.style.fontSize = `${size.toFixed(2)}px`);
  legend.style.width = "";
  legend.classList.remove("two");
  let size = h * 0.4;
  fit(size);
  const wide = legend.offsetWidth;
  if (wide <= room) return;
  size = (size * room) / wide;
  if (size >= h * 0.23) return void fit(size);
  legend.classList.add("two");
  legend.style.width = `${Math.floor(room)}px`;
  for (size = h * 0.27; size > h * 0.12; size -= h * 0.012) {
    fit(size);
    if (legend.scrollHeight <= h * 0.68 && legend.scrollWidth <= room + 1) return;
  }
}

const write = (text: string, pace: number, rise: number) => (label("", "lit"), (writing = { text, from: clock, pace, back: false, rise }));
const erase = (pace: number) => (writing = { text: typed, from: clock, pace, back: true, rise: hero.on.z });

function type() {
  if (!writing) return;
  const { text, from, pace, back, rise } = writing;
  const n = Math.min(text.length, Math.floor((clock - from) * pace));
  const shown = back ? text.length - n : n;
  if (shown !== typed.length) {
    label(text.slice(0, shown), "lit");
    const up = (rise - 0.3) * (shown / text.length);
    hero.go({ z: 0.3 + up, ...glow(up / 0.68) }, 300, 0.8);
  }
  if (n === text.length) writing = null;
}

// ---------- Les logiciels ----------

/** Le logiciel montré, et ceux du film : deux qui changent à chaque visite, puis toujours le dernier de la liste, le plus spectaculaire. */
let turn = 0;
let reel: number[] = [];
const of = (n: number) => data.demos[n % Math.max(1, data.demos.length)];
const figure = (d = demo) => figures.find((f) => f.dataset.slug === d?.slug);

/** Charge les captures d'un logiciel : la première, et la seconde si on va l'essayer. */
function fetchShots(n: number, both = false) {
  const f = figure(of(n))!;
  f.hidden = false;
  if (both) f.classList.add("try");
  for (const img of f.querySelectorAll("img")) if (both || img.closest(".a")) img.loading = "eager";
}

/** Le logiciel dont parle le film. */
function choose(n: number) {
  turn = n;
  demo = of(n);
  if (!demo) return;
  fetchShots(n);
  const now = figure()!;
  for (const f of figures) {
    f.classList.toggle("past", f !== now && f.classList.contains("live"));
    f.classList.toggle("live", f === now);
  }
  for (const el of all(".legend")) el.textContent = demo.legend;
  for (const el of all(".line")) el.textContent = demo.line;
  grown.forEach((g, i) => (g.firstElementChild!.textContent = demo!.grow[i] ?? ""));
  dress(now);
}

/** Un autre logiciel prend la place, sur le même écran. */
function flip(n: number) {
  stage.classList.remove("reach", "tapped");
  choose(n);
  hero.set({ screen: calm.matches ? 1 : 1.35 }).go({ screen: 1 }, 30);
  wall.wave(0, plan.screen.y!, 0.22, plan.screen.w! - 1, plan.screen.d!);
  cue(clock + 0.5, () => figures.forEach((f) => f.classList.remove("past")));
}

/** La capture est-elle arrivée ? `a` : l'accueil du logiciel ; `b` : ce qu'on voit après avoir touché. */
const loaded = (n: number, state = "a") => {
  const img = figure(of(n))?.querySelector<HTMLImageElement>(`.${state} img`);
  return !!img?.complete && img.naturalWidth > 0;
};

/** Donne à la page posée sur l'écran la taille de l'écran, et place le doigt. */
function dress(f: HTMLElement) {
  const [w, h] = plan.size;
  f.style.width = `${w}px`;
  f.style.height = `${h}px`;
  const { tap } = data.demos.find((d) => d.slug === f.dataset.slug)!;
  const [x, y] = plan.phone ? tap.m : tap.d;
  const finger = f.querySelector<HTMLElement>(".tap")!;
  // Si ce qu'on va toucher est trop bas, l'écran défile d'abord, comme sous un pouce (`--up`).
  const all = w * (plan.phone ? 600 / 390 : 0.625);
  const up = Math.max(0, Math.min(all - h, y * all - h * (plan.phone ? 0.6 : 0.66)));
  f.style.setProperty("--up", `${-Math.round(up)}px`);
  finger.style.left = `${x * 100}%`;
  finger.style.top = `${Math.round(y * all - up)}px`;
}

// ---------- Le film ----------

function cue(at: number, act: () => void) {
  cues.push([at, act]);
  cues.sort((a, b) => a[0] - b[0]);
}

/** La touche s'enfonce, et toutes les autres suivent. */
function press() {
  hero.go({ z: 0.52 }, 1400);
  cue(clock + 0.08, () => (wall.wave(0, 0, 1, hero.on.w - 1, hero.on.d), navigator.vibrate?.(12)));
}

/** Le trou, ouvert ou refermé par ce qu'on y a écrit. Sur un téléphone, il est si près qu'il éclaire moins fort. */
const hole = (full: boolean): Partial<Key> => ({ ...plan.hole, z: full ? 0.98 : 0.3, ...glow(full ? 1 : 0), grow: 0 });
const glow = (shut: number) => (plan.phone ? { light: 1.05 - 0.7 * shut, beam: 0.62 - 0.57 * shut } : { light: 1.5 - 1.15 * shut, beam: 1 - 0.95 * shut });

function show(to: Scene) {
  const before = scene;
  scene = to;
  clock = 0;
  cues = [];
  writing = null;
  idle = 0;
  stage.dataset.scene = String(to);
  say(to === 6 ? 0 : to);
  stage.classList.remove("offer");
  steps.forEach((b, i) => (i + 1 === to ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
  key.classList.toggle("full", to === 5 && !!input.value);
  const screen = to === 2 || to === 3;
  if (!(before === 2 && to === 3)) stage.classList.remove("shown");
  if (screen) stage.classList.remove("reach", "tapped");
  for (const f of figures) f.classList.remove("past");
  if (to !== 4) {
    buds.forEach((b) => b.go({ z: GONE, light: 0 }, 260));
    grown.forEach((g) => g.classList.remove("lit"));
  }
  if (to !== 6) {
    go.go({ z: GONE, screen: 0, light: 0 }, 260);
    pair.forEach((m) => m.go({ z: GONE }, 260));
    power.go({ on: 1 }, 26);
  }
  if (!screen) hero.go({ screen: 0 }, 900);
  placeSteps();
  placePlate();
  scenes[to](before);
  wake();
}

/** La phrase de la scène. */
function say(n: Scene | 0) {
  for (const b of all("[data-beat]")) b.classList.toggle("on", b.dataset.beat === String(n));
}

const placePlate = () => plate.go({ z: plan.phone && (scene === 2 || scene === 3) ? H0 + 0.05 : GONE }, 120);

/** Pose les touches de la scène 4. */
function placeBuds() {
  const at = spots();
  buds.forEach((b, i) => b.set({ x: at[i]![0], y: at[i]![1], w: at[i]![2], d: at[i]![3] }));
  const [x, y, w, d] = at[0]!;
  hero.go({ x, y, w, d, z: H0 + 0.1, slope: 0, radius: 0.28, light: 0.2, beam: 0, grow: 0 }, 60);
}

const scenes: Record<Scene, (before: Scene) => void> = {
  1() {
    // Le mur est complet ; une touche tombe, et la lumière sort.
    const late = power.on.on < 0.05 ? 0.55 : 0;
    eye.go(plan.rest, 30);
    if (calm.matches) return void (hero.set(hole(false)), label(data.empty, "ghost"));
    label(data.empty, "off");
    hero.go({ ...plan.hole, grow: 0 }, 90);
    cue(late, () => (hero.go({ z: 0.3, ...glow(0) }, 150, 0.62), wall.wave(0, 0, plan.phone ? 0.24 : 0.34, plan.hole.w! - 1, 1)));
    cue(late + 0.4, () => (key.dataset.mode = "ghost"));
    // Deux besoins, deux métiers : ceux des premiers logiciels qui vont sortir du mur. Le dernier écrit sort le premier.
    let t = late + 0.95;
    const other = of(reel[reel.indexOf(turn) + 1] ?? turn);
    if (other && other !== demo) {
      const text = other.need;
      cue(t, () => write(text, 36, 0.72));
      t += text.length / 36 + 0.32;
      cue(t, () => erase(110));
      t += text.length / 110 + 0.06;
    }
    const need = demo?.need ?? data.ideas[0]!;
    cue(t, () => write(need, 34, 0.98));
    cue(t + need.length / 34 + 0.32, () => next(demo ? 2 : 5));
  },

  2(before) {
    if (!demo) return void show(5);
    eye.go(plan.show, 30);
    const appear = () => (stage.classList.add("shown"), hero.go({ screen: 1 }, 40));
    let t = 0.3;
    if (before === 1) {
      label(demo.need, "lit");
      hero.go({ ...plan.hole, light: 0.35, beam: 0.05 }, 300);
      press();
      cue(0.42, () => {
        key.dataset.mode = "off";
        hero.go({ grow: 1 }, 400).go({ ...plan.screen, light: 0.5, beam: 0 }, 42, 0.92);
      });
      cue(1.3, () => hero.go({ grow: 0 }, 60));
      t = 0.66;
    } else {
      label("", "off");
      hero.go({ ...plan.screen, light: 0.5, beam: 0, grow: 0 }, 60);
    }
    cue(t, appear);
    // Le premier répond au besoin écrit ; les autres passent, pour d'autres métiers.
    t += 2.4;
    for (const n of playing ? reel.slice(reel.indexOf(turn) + 1) : []) {
      fetchShots(n, n === reel.at(-1));
      cue(t, () => playing && loaded(n) && flip(n));
      t += 1.6;
    }
    cue(t + 0.1, () => next(3));
  },

  3(before) {
    if (!demo) return void show(5);
    label("", "off");
    eye.go(plan.close, 14);
    hero.go({ ...plan.screen, light: 0.5, beam: 0, grow: 0 }, 60);
    const late = before === 2 ? 0 : 0.3;
    cue(late, () => (stage.classList.add("shown"), hero.go({ screen: 1 }, 40)));
    // Un doigt touche l'écran, le logiciel répond.
    fetchShots(turn, true);
    cue(late + 0.6, () => stage.classList.add("reach"));
    const touch = () => {
      if (!loaded(turn, "b") && clock < 6) return cue(clock + 0.2, touch);
      stage.classList.add("tapped");
      wall.wave(0, plan.screen.y!, 0.16, plan.screen.w! - 1, plan.screen.d!);
      cue(clock + 3.2, () => next(4));
    };
    cue(late + 1.5, touch);
  },

  4() {
    eye.go(plan.rest, 20);
    label("", "off");
    placeBuds();
    buds.forEach((b, i) =>
      cue(0.5 + (i ? 0.2 + i * 0.26 : 0), () => {
        b.go({ z: H0 + 0.12, light: 0.2 }, 170, 0.5);
        if (i) wall.wave(b.on.x, b.on.y, 0.09);
        grown[i]!.classList.add("lit");
      }),
    );
    cue(5.2, () => next(5));
  },

  5() {
    eye.go(plan.rest, 30);
    hero.go(hole(!!input.value), 70);
    if (input.value) label(input.value, "lit");
    else label(data.write, "ghost");
  },

  // Le bouton du visiteur entre dans le mur. Tout s'éteint ; puis la lumière repart de lui.
  6() {
    eye.go(plan.sent, 30);
    label(input.value.trim(), "lit");
    const offer = () => {
      go.go({ z: H0 + 0.22, light: 0.5 }, 150, 0.6).go({ screen: 1.7 }, 90);
      hero.go({ light: 0.6, beam: 0.12 }, 20);
      stage.classList.add("offer");
    };
    const others = () => pair.forEach((m) => m.go({ z: H0 + 0.08 }, 150, 0.6));
    // Le cadre du clavier attend qu'on s'en serve : la touche est déjà la seule allumée.
    const ready = () => (send.classList.add("quiet"), send.focus({ preventScroll: true }));
    if (calm.matches) {
      hero.set({ ...plan.hole, z: H0 + 0.02, grow: 0 });
      return void (say(6), offer(), others(), cue(0.1, ready));
    }
    hero.go({ ...plan.hole, z: H0 - 0.16, light: 0, beam: 0, grow: 0 }, 900);
    cue(0.09, () => navigator.vibrate?.(18));
    cue(0.14, () => (hero.go({ z: H0 + 0.02 }, 700), power.go({ on: 0 }, 500), (key.dataset.mode = "off")));
    cue(0.62, () => {
      say(6);
      key.dataset.mode = "lit";
      power.go({ on: 1 }, 260);
      hero.go({ light: 1.1, beam: 0.35 }, 160);
      wall.wave(0, 0, 1.1, plan.hole.w! - 1, 1);
    });
    cue(1.35, offer);
    cue(1.6, others);
    cue(1.75, ready);
  },
};

/** La scène suivante, si le film joue encore. */
function next(to: Scene) {
  if (!playing) return;
  // Le logiciel n'est pas encore arrivé (réseau lent) : le film l'attend, quelques secondes au plus.
  if (to === 2 && !loaded(turn) && clock < 12) return cue(clock + 0.2, () => next(to));
  if (to >= 5) playing = false;
  paused = false;
  controls();
  show(to);
}

function play(on: boolean) {
  playing = on;
  if (!on) paused = true;
  controls();
  if (on && scene >= 5) (choose(reel[0] ?? 0), figures.forEach((f) => f.classList.remove("past")));
  // La scène est finie : on passe à la suivante. Sinon, elle s'en charge.
  if (on && (!cues.length || scene >= 5 || paused)) next(scene < 5 ? ((scene + 1) as Scene) : 1);
  wake();
}

function controls() {
  stage.classList.toggle("playing", playing);
  const say = $("play").querySelector<HTMLElement>("span")!;
  say.textContent = playing ? say.dataset.pause! : say.dataset.play!;
}

/** Quand personne n'écrit, le trou propose, à voix basse. */
function suggest(dt: number) {
  if (scene !== 5 || input.value || document.activeElement === input || calm.matches) return;
  idle += dt;
  const lap = 4.4;
  const t = idle - 3.2;
  if (t < 0) return;
  const word = data.ideas[Math.floor(t / lap) % data.ideas.length]!;
  const at = t % lap;
  const shown = Math.max(0, Math.min(word.length, Math.floor(at < 3.3 ? at * 19 : word.length - (at - 3.3) * 46)));
  if (shown !== typed.length || !word.startsWith(typed)) label(word.slice(0, shown), "ghost");
}

// ---------- Le visiteur ----------

/** Met ses mots dans le message, et les rend. */
function reading() {
  // Un caractère coupé en deux ferait échouer l'adresse.
  const value = input.value.trim().replace(/\p{Surrogate}/gu, "");
  const text = encodeURIComponent(data.message.replace("{button}", () => value));
  send.href = data.send + text;
  document.querySelectorAll<HTMLAnchorElement>("a.mail").forEach((a) => (a.href = data.mailto + (value ? text : "")));
  return value;
}

function yours() {
  if (scene === 5) return;
  play(false);
  show(5);
}

input.addEventListener("focus", () => {
  yours();
  if (!input.value) label("", "lit");
  relayout();
});
input.addEventListener("blur", () => {
  if (!input.value && scene === 5) (label(data.write, "ghost"), (idle = 0));
  relayout();
});
input.addEventListener("input", () => {
  yours();
  const full = !!input.value;
  key.classList.toggle("full", full);
  label(input.value, "lit");
  hero.go(hole(full), 240, 0.6);
  // Chaque lettre fait frémir le mur.
  wall.wave(0, 0, 0.045);
  reading();
  wake();
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (scene === 6) return;
  if (!reading()) return void input.focus();
  play(false);
  show(6);
  input.blur();
});
addEventListener("keydown", () => send.classList.remove("quiet"));
$("edit").addEventListener("click", () => (show(5), input.focus()));

// Un repère mène à sa scène, et le film s'arrête là.
steps.forEach((b, i) => b.addEventListener("click", () => (play(false), show((i + 1) as Scene))));
$("play").addEventListener("click", () => play(!playing));
for (const b of all(".another"))
  b.addEventListener("click", () => {
    play(false);
    if (scene !== 2) show(2);
    cues = [];
    label("", "off");
    hero.go({ ...plan.screen, light: 0.5, beam: 0, grow: 0 }, 60);
    stage.classList.add("shown");
    const n = (turn + 1) % data.demos.length;
    fetchShots(n);
    const swap = () => (loaded(n) || clock > 8 ? flip(n) : cue(clock + 0.1, swap));
    clock = 0;
    swap();
    wake();
  });

// ---------- Le mur sous la main ----------

const free = (e: Event) => !(e.target as Element).closest("a,button,input,label");
/** Depuis quand la souris ne bouge plus : sa trace s'efface, et le mur peut se reposer. */
let still = 0;
addEventListener("pointermove", (e) => {
  const mouse = e.pointerType === "mouse";
  still = 0;
  if (mouse || e.buttons) wall.touch([e.clientX, e.clientY], mouse ? 0.8 : 1);
  if (mouse && !calm.matches) lean.go({ x: e.clientX / W - 0.5, y: e.clientY / H - 0.5 }, 14);
  wake();
});
addEventListener("pointerdown", (e) => {
  if (!free(e)) return;
  still = 0;
  wall.touch([e.clientX, e.clientY], 1);
  const [x, y] = wall.locate(e.clientX, e.clientY);
  wall.wave(x, y, 0.3);
  wake();
});
for (const name of ["pointerup", "pointercancel"] as const)
  addEventListener(name, (e) => {
    if (e.pointerType !== "mouse") (wall.touch(), wake());
  });
document.addEventListener("pointerleave", () => (wall.touch(), lean.go({ x: 0, y: 0 }, 8), wake()));

// ---------- L'horloge ----------

let raf = 0;
let then = 0;
let rested = 0;
let scale = 1;
/** Durées des dernières images, et ce qu'une baisse de qualité devait améliorer : [durée d'avant, échelle d'avant]. */
const spans: number[] = [];
let trial: [number, number] | null = null;
let settled = false;

function tick(dt: number) {
  clock += dt;
  while (cues.length && cues[0]![0] <= clock) cues.shift()![1]();
  type();
  suggest(dt);
  if ((still += dt) > 2.5) wall.touch();
  let moving = false;
  for (const m of movers) moving = m.step(dt) || moving;
  wall.power = power.on.on;
  wall.sheen = lean.on.x * 0.8;
  wall.spill = [0.0075 * hero.on.screen, 0.0088 * hero.on.screen, 0.01 * hero.on.screen];
  wall.step(dt);
  // Le trou respire, comme la lumière d'un ordinateur en veille ; et l'œil suit la main.
  const { light, beam } = hero.on;
  const { tx, ty } = wall.view;
  const breath = beam > 0.4 && !calm.matches ? 1 + 0.14 * Math.sin(wall.time * 1.25) : 1;
  Object.assign(hero.on, { light: light * breath, beam: beam * breath });
  const far = plan.phone ? 0.25 : 0.9;
  Object.assign(wall.view, { tx: tx + lean.on.x * far, ty: ty - lean.on.y * far * 0.55 });
  wall.draw();
  place();
  Object.assign(wall.view, { tx, ty });
  Object.assign(hero.on, { light, beam });
  return moving || wall.busy || !!writing || cues.length > 0;
}

/** La dernière taille donnée à chaque élément : la relire obligerait le navigateur à recalculer la page à chaque image. */
const sizes = new WeakMap<HTMLElement, string>();
/** Donne une taille à un élément ; faux si elle n'a pas changé. */
function resize(el: HTMLElement, w: number, h: number) {
  if (sizes.get(el) === `${w}×${h}`) return false;
  sizes.set(el, `${w}×${h}`);
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  return true;
}

/** Pose la page sur le mur. */
function place() {
  const { unit, phone, hole } = plan;
  const [w, h] = [Math.round(hole.w! * 2 * unit), Math.round(2 * unit)];
  if (resize(key, w, h)) {
    key.style.setProperty("--kh", `${h}px`);
    fitLabel();
  }
  if (key.dataset.mode !== "off" || scene === 5 || scene === 1) wall.lay(key, hero.on, w, h);
  if (stage.classList.contains("shown")) for (const f of figures) if (f.matches(".live,.past")) wall.lay(f, hero.on, ...plan.size);
  const px = unit * 1.15;
  const up = (m: Mover<Key>) => m.on.z > GONE + 0.05;
  marks.forEach((m, i) => up(m) && sized(steps[i]!, m.on, px, phone ? 0.3 : 0.235));
  if (up(plate)) sized($("plate"), plate.on, unit * 1.06, 0.3);
  if (scene === 4) buds.forEach((b, i) => sized(grown[i]!, b.on, unit, phone ? 0.32 : 0.17));
  if (scene === 6) {
    sized(send, go.on, px, 0.205, 32);
    after.forEach((el, i) => sized(el, pair[i]!.on, px, phone ? 0.3 : 0.235));
  }
}

/** Donne à un élément la taille de sa touche, un texte qui y tient, et sa place. `type` : corps, en part de sa hauteur. */
function sized(el: HTMLElement, k: Key, px: number, type: number, most = 26) {
  const [a, b] = [Math.round(k.w * 2 * px), Math.round(k.d * 2 * px)];
  if (resize(el, a, b)) {
    const size = Math.min(most, Math.max(13, b * type));
    el.style.fontSize = `${size.toFixed(1)}px`;
    // Largeurs mesurées à plat, sans la perspective.
    const parts = ([...el.children] as HTMLElement[]).filter((p) => getComputedStyle(p).display !== "none");
    const wide = parts.length ? parts.reduce((sum, p) => sum + (p.offsetWidth ?? 1.05 * size), (parts.length - 1) * 0.6 * size) : el.scrollWidth;
    if (wide > a * 0.92) el.style.fontSize = `${((size * a * 0.92) / wide).toFixed(1)}px`;
  }
  wall.lay(el, k, a, b);
}

function frame(now: number) {
  raf = 0;
  const gap = now - then;
  then = now;
  if (!rested && gap < 400 && !settled) measure(gap);
  const alive = tick(Math.min(0.05, Math.max(0.001, gap / 1000)));
  rested = alive ? 0 : rested + gap / 1000;
  // Au repos, le trou respire et propose encore une minute, à petite vitesse, puis l'image se fige.
  if (alive) wake();
  else if (rested < 60 && !calm.matches) setTimeout(wake, 45);
  else if (scene === 5 && key.dataset.mode === "ghost") label(data.write, "ghost");
}

/**
 * L'appareil peine : on calcule moins de pixels plutôt que de saccader. Si cela n'accélère rien, c'est le système qui
 * limite la cadence (mode économie d'énergie) : on rend sa qualité à l'image, et on n'y touche plus.
 */
function measure(gap: number) {
  spans.push(gap);
  if (spans.length < 24) return;
  const typical = spans.sort((a, b) => a - b)[12]!;
  spans.length = 0;
  if (trial && typical > trial[0] * 0.88) {
    scale = trial[1];
    settled = true;
  } else if (typical > 23 && scale > 0.6) {
    trial = [typical, scale];
    scale = Math.max(0.6, scale * 0.75);
    if (typical > 60) wall.samples = 0;
  } else {
    settled = typical <= 23;
    return;
  }
  paint();
}

function wake() {
  if (raf || document.hidden) return;
  if (performance.now() - then > 200) then = performance.now() - 16;
  raf = requestAnimationFrame(frame);
}

/** Tout reprend sa place : fenêtre redimensionnée, téléphone tourné, clavier ouvert. */
function relayout() {
  if (!stage.clientWidth || !stage.clientHeight) return;
  // Clavier refermé : Safari laisse parfois la page décalée, et le visiteur ne pourrait pas la remettre en place.
  if (scrollY && document.activeElement !== input && window.visualViewport?.scale === 1) scrollTo(0, 0);
  layout();
  scale = Math.min(trial ? scale : 9, devicePixelRatio || 1, plan.phone ? 2 : 1.35);
  eye.go(scene === 2 ? plan.show : scene === 3 ? plan.close : scene === 6 ? plan.sent : plan.rest, root.classList.contains("typing") ? 200 : 90);
  if (scene === 4) placeBuds();
  else hero.go(scene === 2 || scene === 3 ? plan.screen : plan.hole, 90);
  paint();
  figures.filter((f) => f.matches(".live,.past")).forEach(dress);
  placeSteps(true);
  placePlate();
  fitLabel();
  wake();
}

for (const name of ["resize", "scroll"] as const) (addEventListener(name, relayout), window.visualViewport?.addEventListener(name, relayout));
// Quand on tourne un iPhone, `resize` arrive avant que Safari sache que le téléphone est debout ou couché.
tall.addEventListener("change", relayout);
document.addEventListener("visibilitychange", wake);
const flat = () => root.classList.toggle("flat", !wall.gl || wall.gl.isContextLost());
$("wall").addEventListener("webglcontextlost", (e) => (e.preventDefault(), flat()));
$("wall").addEventListener("webglcontextrestored", () => (wall.init(), flat(), relayout()));

// ---------- Départ ----------

flat();
// Un logiciel différent à chaque visite.
let visit = 0;
try {
  visit = Number(localStorage.getItem("visit")) || 0;
  localStorage.setItem("visit", String(visit + 1));
} catch {
  // Stockage bloqué : le premier logiciel convient.
}
layout();
eye.set(plan.rest);
hero.set(plan.hole);
const others = Math.max(1, data.demos.length - 1);
reel = [...new Set([visit % others, (visit + 1) % others, data.demos.length - 1])].filter((n) => n >= 0);
choose(reel[0] ?? 0);

/** Un lien peut porter le bouton d'un prospect, déjà écrit : /fr/#Relancer les impayés */
function fromLink() {
  let wish = "";
  try {
    wish = Array.from(decodeURIComponent(location.hash.slice(1)).trim()).slice(0, 60).join("");
  } catch {
    // Adresse mal formée : on l'ignore.
  }
  if (!wish) return false;
  input.value = wish;
  reading();
  play(false);
  show(5);
  return true;
}
addEventListener("hashchange", fromLink);
calm.addEventListener("change", () => calm.matches && scene < 5 && (play(false), show(scene)));

if (!fromLink()) {
  playing = !calm.matches;
  controls();
  show(1);
}
relayout();
document.fonts?.ready.then(relayout);
root.classList.add("ready");
