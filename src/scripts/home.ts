/**
 * L'accueil : un petit film joué dans le mur (wall.ts), puis le trou attend ce que le visiteur va y écrire.
 *
 *   1 le besoin     il manque une touche ; un vrai besoin s'écrit dans le trou
 *   2 le logiciel   la touche s'enfonce, la vague part, le logiciel d'un vrai client sort du mur
 *   3 l'essai       on s'approche ; la réponse au besoin se détache de l'écran
 *   4 la suite      d'autres touches s'allument autour : le logiciel grandit
 *   5 à vous        le trou se rouvre ; on écrit, on appuie, et le message part chez Devmaster
 *
 * Chaque scène fixe des poses (où va chaque touche, où va l'œil) ; des ressorts y mènent. On peut donc sauter d'une
 * scène à l'autre à tout moment. Sans WebGL, sans animations ou sans script, tous les textes et tous les liens restent.
 */
import { H0, Wall, type Key, type View } from "./wall";

interface Demo {
  slug: string;
  need: string;
  legend: string;
  grow: string[];
  /** Cadrage sur téléphone : gauche, haut, largeur (parts de l'image). */
  phone: [number, number, number];
  /** Ce qui se détache de l'écran : gauche, haut, largeur, hauteur (parts de l'image). */
  lift: [number, number, number, number];
  liftPhone?: [number, number, number, number];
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

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const key = $("key");
const input = $<HTMLInputElement>("need");
const legend = $("legend");
const steps = [...stage.querySelectorAll<HTMLButtonElement>("#steps button")];
const grown = [...stage.querySelectorAll<HTMLElement>("#grow li")];
/** Les deux touches qui accompagnent l'envoi : par e-mail, modifier. */
const after = [...stage.querySelectorAll<HTMLElement>("#after > *")];
const figures = [...stage.querySelectorAll<HTMLElement>("figure")];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Téléphone, ou tablette debout : la même condition que dans la feuille de style. */
const tall = matchMedia("(max-width: 1100px) and (max-aspect-ratio: 9/10)");
const wall = new Wall($<HTMLCanvasElement>("wall"));

// ---------- Ressorts ----------

/** Mène des nombres vers leur cible, sans à-coup, quelle que soit leur vitesse du moment. */
class Mover<T extends object> {
  private v: Record<string, number> = {};
  private to: Record<string, [number, number, number]> = {};
  constructor(readonly on: T) {}
  /** `k` : raideur (pulsation au carré) ; `z` : amortissement, 1 sans rebond. */
  go(to: Partial<T>, k = 90, z = 1) {
    for (const [name, value] of Object.entries(to)) {
      this.to[name] = [value as number, k, z];
      if (calm.matches) (this.on as Record<string, number>)[name] = value as number;
    }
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

const blank = (over: Partial<Key> = {}): Key => ({ x: 0, y: 0, w: 1, d: 0.5, z: H0, slope: 0, radius: 0.22, light: 0, beam: 0, grow: 0, screen: 0, ...over });
const hero = new Mover(blank());
const eye = new Mover<View>(wall.view);
const marks = steps.map(() => new Mover(blank()));
const buds = grown.map(() => new Mover(blank({ z: 0.02 })));
/** Sur téléphone, le nom du logiciel est gravé sur une touche, sous l'écran. */
const plate = new Mover(blank({ z: 0.02 }));
const power = new Mover({ on: 0 });

// ---------- Mise en page : où sont les choses, à cette taille d'écran ----------

interface Plan {
  phone: boolean;
  /** Y a-t-il la place pour les repères du film ? */
  steps: boolean;
  /** Pixels par case, à la distance de la touche. */
  unit: number;
  dist: number;
  hole: Partial<Key>;
  screen: Partial<Key>;
  /** L'œil : au repos, devant le logiciel, puis tout près. */
  rest: Partial<View>;
  show: Partial<View>;
  close: Partial<View>;
  size: [number, number];
}
let plan: Plan;
let W = 0;
let H = 0;
let demo: Demo | undefined;

const middle = (y: number) => 0.5 - y;

function layout() {
  const now = { ...wall.view };
  const vv = window.visualViewport;
  W = stage.clientWidth;
  H = stage.clientHeight;
  // Clavier d'un téléphone ouvert : la page se resserre dans ce qui reste visible.
  const seen = vv ? Math.min(H, vv.height) : H;
  const typing = document.activeElement === input && seen < H * 0.8;
  root.classList.toggle("typing", typing);
  const phone = tall.matches;
  const w = phone ? 3 : 5;
  const width = phone ? Math.min(0.84 * W, 0.62 * H) : Math.min(0.44 * W, 0.72 * H);
  const unit = width / (2 * w);
  const focal = 2.4;
  const dist = (focal * H) / unit;
  const at = typing ? Math.max(0.3, (seen - 1.7 * unit) / H) : phone ? 0.6 : H < 520 ? 0.7 : 0.685;
  const el = phone ? 46 : 42;
  const rest: Partial<View> = { el, focal, dist, tx: 0, ty: 0, sx: 0, sy: middle(at), blur: 0.018, fog: phone ? 0.115 : 0.125 };
  const show = phone ? { ...rest, sy: middle(at + 0.02) } : rest;
  // L'écran commence deux cases devant la touche et monte aussi haut que les phrases le permettent.
  Object.assign(wall.view, show);
  wall.width = W;
  wall.height = H;
  const under = Math.max(...[2, 3].map((n) => stage.querySelector(`[data-beat="${n}"]`)!.getBoundingClientRect().bottom)) + (phone ? 12 : 18);
  let screen: Partial<Key> = {};
  for (let back = phone ? 6 : 5; back > 0; back--) {
    screen = { w: phone ? 3 : 6, d: (back + 2) / 2, y: (back - 2) / 2, slope: 0.39, z: H0 + 0.2 + 0.39 * ((back + 2) / 2) };
    if (wall.corners({ ...blank(), ...screen } as Key)[0][1] >= under) break;
  }
  const steps = H >= (phone ? 600 : 520);
  stage.classList.toggle("short", !steps);
  plan = {
    phone,
    steps,
    unit,
    dist,
    hole: { x: 0, y: 0, w, d: 1, slope: 0, radius: 0.33 },
    screen: { x: 0, radius: 0.42, ...screen },
    show,
    close: phone ? show : { ...rest, dist: dist * 0.93 },
    rest,
    size: [Math.round(screen.w! * 2 * unit * (phone ? 1.12 : 1.3)), 0],
  };
  plan.size[1] = Math.round((plan.size[0] * screen.d! * Math.hypot(1, screen.slope!)) / screen.w!);
  Object.assign(wall.view, now);
  plate.set({ x: 0, y: -2.5, w: 3, d: 0.5 });
}

/** Les repères du film : une rangée de touches en bas du mur. À l'envoi, les deux du milieu proposent une autre voie. */
function placeSteps() {
  const { phone } = plan;
  const sending = scene === 6;
  // Toujours sous la plaque du logiciel.
  const row = Math.min(phone ? -4 : -3, Math.round(wall.locate(W / 2, H * (phone ? 0.825 : 0.885))[1] - 0.5));
  marks.forEach((m, i) => {
    const w = phone && !sending ? 0.5 : 1.5;
    const outer = !plan.steps || (sending && phone && (i === 0 || i === 3));
    m.set({ x: outer ? 60 : (i - 1.5) * 2 * w, y: row + 0.5 + (sending && phone ? 1 : 0), w, d: 0.5 });
  });
}

/** Les touches de la scène 4 : la première est celle du client, les autres s'ajoutent. */
function spots(): [number, number, number, number][] {
  return plan.phone
    ? [[-1.5, 1.5], [1.5, 1.5], [-1.5, 0.5], [1.5, 0.5], [-1.5, -0.5], [1.5, -0.5], [-1.5, -1.5]].map(([x, y]) => [x!, y!, 1.5, 0.5])
    : [[0, 1], [-4, 1], [4, 1], [-4, 3], [0, 3], [4, 3], [0, -1]].map(([x, y]) => [x!, y!, 2, 1]);
}

// ---------- Le film ----------

let scene: Scene = 1;
let playing = false;
let clock = 0;
/** Ce qui doit encore se passer dans cette scène : [moment, action]. */
let cues: [number, () => void][] = [];
let typed = "";
let writing: { text: string; from: number; pace: number } | null = null;
let ghost = 0;

function label(text: string, mode: "" | "ghost" | "lit" = "lit") {
  typed = text;
  legend.textContent = text;
  key.dataset.mode = mode;
  fitLabel();
}

/** Le texte tient toujours sur la touche. */
function fitLabel() {
  const [w, h] = [key.offsetWidth, key.offsetHeight];
  if (!w) return;
  const sending = key.dataset.mode === "send";
  const el = sending ? $("send") : legend;
  const size = h * (sending ? 0.34 : 0.4);
  key.style.fontSize = `${size.toFixed(2)}px`;
  // Au bout de la touche, le bouton « Entrée » prend sa place.
  const room = scene === 5 && input.value ? w - 1.02 * h : w * 0.86;
  const wide = el.offsetWidth;
  if (wide > room) key.style.fontSize = `${Math.max(h * 0.19, (size * room) / wide).toFixed(2)}px`;
}

function write(text: string, pace = 21) {
  writing = { text, from: clock, pace };
}

/** La touche s'enfonce, et toutes les autres suivent. */
function press(force = 1) {
  hero.go({ z: 0.52 }, 1400, 1);
  cues.unshift([clock + 0.08, () => (wall.wave(0, 0, force, hero.on.w - 1, hero.on.d), navigator.vibrate?.(12))]);
  cues.sort((a, b) => a[0] - b[0]);
}

const figure = () => figures.find((f) => f.dataset.slug === demo?.slug);

/** Le logiciel dont parle le film. */
function choose(n: number) {
  demo = data.demos[n % Math.max(1, data.demos.length)];
  for (const f of figures) f.hidden = f !== figure();
  if (!demo) return;
  for (const el of stage.querySelectorAll(".legend-line")) el.textContent = demo.legend;
  grown.forEach((g, i) => (g.textContent = demo!.grow[i] ?? ""));
}

function show(to: Scene) {
  const before = scene;
  scene = to;
  clock = 0;
  cues = [];
  writing = null;
  stage.dataset.scene = String(to);
  stage.querySelectorAll<HTMLElement>("[data-beat]").forEach((b) => b.classList.toggle("on", b.dataset.beat === String(to)));
  steps.forEach((b, i) => {
    const on = i + 1 === to;
    b.toggleAttribute("aria-current", on);
    marks[i]!.go({ light: on ? 0.3 : 0, z: H0 + (on ? 0.12 : 0.03) }, 60);
  });
  stage.classList.toggle("lifted", false);
  stage.classList.toggle("shown", to === 2 ? before === 3 : to === 3);
  if (to !== 4) buds.forEach((b) => b.go({ z: 0.02, light: 0 }, 260));
  stage.classList.toggle("grown", to === 4);
  plate.go(plan.phone && (to === 2 || to === 3) ? { z: H0 + 0.05 } : { z: 0.02 }, 120);
  if ((to === 6) !== (before === 6)) placeSteps();

  if (to === 1) {
    // Le mur est complet ; une touche tombe, et la lumière sort.
    const late = before === 1 && !power.on.on ? 0.55 : 0;
    eye.go(plan.rest, 30);
    label(data.empty, "off");
    hero.go({ ...plan.hole, screen: 0, grow: 0 }, 90);
    cues = [
      [late, () => (hero.go({ z: 0.3, light: 1.5, beam: 1 }, 150, 0.62), wall.wave(0, 0, 0.42, plan.hole.w! - 1, 1))],
      [late + 0.4, () => (key.dataset.mode = "ghost")],
      [late + 1.75, () => (label("", "lit"), write(demo?.need ?? data.ideas[0]!))],
      [late + 4.35, () => next(2)],
    ];
  } else if (to === 2) {
    eye.go(plan.show, 30);
    if (before === 3) {
      hero.go({ ...plan.screen, screen: 1, light: 0.5, beam: 0, grow: 0 }, 60);
      cues = [[4.4, () => next(3)]];
    } else {
      label(demo?.need ?? data.ideas[0]!, "lit");
      hero.go({ ...plan.hole, light: 0.35, beam: 0.05 }, 300);
      press();
      cues.push(
        [0.42, () => {
          key.dataset.mode = "off";
          hero.go({ grow: 1 }, 400).go({ ...plan.screen, light: 0.5, beam: 0 }, 42, 0.92);
        }],
        [0.66, () => (stage.classList.add("shown"), hero.go({ screen: 1 }, 40))],
        [1.3, () => hero.go({ grow: 0 }, 60)],
        [5, () => next(3)],
      );
    }
  } else if (to === 3) {
    key.dataset.mode = "off";
    hero.go({ ...plan.screen, screen: 1, light: 0.5, beam: 0, grow: 0 }, 60);
    eye.go(plan.close, 12);
    cues = [
      [0.7, () => stage.classList.add("lifted")],
      [4.6, () => next(4)],
    ];
  } else if (to === 4) {
    eye.go(plan.rest, 20);
    key.dataset.mode = "off";
    const at = spots();
    const [x, y, w, d] = at[0]!;
    hero.go({ screen: 0 }, 900).go({ x, y, w, d, z: H0 + 0.1, slope: 0, radius: 0.28, light: 0.2, beam: 0, grow: 0 }, 60);
    buds.forEach((b, i) => {
      const [bx, by, bw, bd] = at[i]!;
      b.set({ x: bx, y: by, w: bw, d: bd, radius: 0.28 });
      cues.push([
        0.55 + (i ? 0.25 + i * 0.3 : 0),
        () => {
          b.go({ z: H0 + 0.12, light: 0.2 }, 170, 0.5);
          if (i) wall.wave(bx, by, 0.09);
          grown[i]!.classList.add("lit");
        },
      ]);
    });
    cues.push([5.6, () => next(5)]);
  } else {
    grown.forEach((g) => g.classList.remove("lit"));
    eye.go(plan.rest, 30);
    if (to === 5) {
      hero.go({ screen: 0 }, 900).go({ ...plan.hole, z: input.value ? 0.98 : 0.3, light: input.value ? 0.35 : 1.5, beam: input.value ? 0.05 : 1, grow: 0 }, 70);
      if (input.value) label(input.value, "lit");
      else label(data.write, "ghost");
      ghost = 0;
    } else {
      hero.go({ ...plan.hole, light: 0.35, beam: 0.05, screen: 0, grow: 0 }, 300);
      press(1.15);
      key.dataset.mode = "off";
      // La touche revient allumée : c'est elle, maintenant, qui envoie.
      cues.push([
        0.5,
        () => {
          hero.go({ z: 1.08, light: 0.8, beam: 0.3 }, 150, 0.5).go({ screen: 0.95 }, 60);
          key.dataset.mode = "send";
          fitLabel();
          $("send").focus({ preventScroll: true });
        },
      ]);
    }
  }
  if (to !== 4) grown.forEach((g) => g.classList.remove("lit"));
  wake();
}

/** La scène suivante, si le film joue encore. */
function next(to: Scene) {
  if (!playing) return;
  // Le logiciel n'est pas encore arrivé (réseau lent) : le film l'attend, trois secondes au plus.
  const img = to === 2 ? figure()?.querySelector("img") : null;
  if (img && !img.complete && clock < 7.5) return void cues.push([clock + 0.2, () => next(to)]);
  if (to >= 5) playing = false;
  controls();
  show(to);
}

function play(on: boolean) {
  playing = on;
  controls();
  if (on && !cues.length) next(scene < 5 ? ((scene + 1) as Scene) : 1);
  wake();
}

function controls() {
  stage.classList.toggle("playing", playing);
}

/** Quand personne n'écrit, le trou propose, à voix basse. */
function suggest(dt: number) {
  if (scene !== 5 || input.value || document.activeElement === input || calm.matches) return;
  ghost += dt;
  const turn = 4.4;
  const start = 3.2;
  if (ghost < start) return;
  const n = Math.floor((ghost - start) / turn);
  const t = (ghost - start) % turn;
  const word = data.ideas[n % data.ideas.length]!;
  const shown = Math.max(0, Math.min(word.length, Math.floor(t < 3.3 ? t * 19 : word.length - (t - 3.3) * 46)));
  const text = word.slice(0, shown);
  if (text !== typed) label(text, "ghost");
}

// ---------- Le visiteur écrit ----------

function reading() {
  const value = input.value.trim();
  const link = $<HTMLAnchorElement>("send");
  const text = data.message.replace("{button}", value);
  link.href = data.send + encodeURIComponent(text);
  document.querySelectorAll<HTMLAnchorElement>("a.mail").forEach((a) => (a.href = data.mailto + (value ? encodeURIComponent(text) : "")));
  return value;
}

function open() {
  if (scene === 5) return;
  play(false);
  show(5);
}

input.addEventListener("focus", () => {
  open();
  root.classList.add("writing");
  if (!input.value) label("", "lit");
  relayout();
});
input.addEventListener("blur", () => {
  root.classList.remove("writing");
  if (!input.value && scene === 5) (label(data.write, "ghost"), (ghost = 0));
  relayout();
});
input.addEventListener("input", () => {
  if (scene !== 5) open();
  const full = !!input.value;
  label(input.value, "lit");
  hero.go({ z: full ? 0.98 : 0.3, light: full ? 0.35 : 1.5, beam: full ? 0.05 : 1 }, 240, 0.6);
  // Chaque lettre fait frémir le mur.
  wall.wave(0, 0, 0.045);
  key.classList.toggle("full", full);
  reading();
  wake();
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!reading()) return void input.focus();
  input.blur();
  play(false);
  show(6);
});
$("edit").addEventListener("click", () => {
  show(5);
  input.focus();
});

// Un repère mène à sa scène, et le film s'arrête là.
steps.forEach((b, i) => b.addEventListener("click", () => (play(false), show((i + 1) as Scene))));
$("play").addEventListener("click", () => play(!playing));

// ---------- Le mur sous la main ----------

const free = (e: Event) => !(e.target as Element).closest("a,button,input,label");
/** L'œil suit un peu la main : le mur a une épaisseur. */
const lean = new Mover({ x: 0, y: 0 });
addEventListener("pointermove", (e) => {
  const mouse = e.pointerType === "mouse";
  if (mouse || e.buttons) wall.touch([e.clientX, e.clientY], mouse ? 0.8 : 1);
  if (mouse && !calm.matches) lean.go({ x: e.clientX / W - 0.5, y: e.clientY / H - 0.5 }, 14);
  wake();
});
addEventListener("pointerdown", (e) => {
  if (!free(e)) return;
  wall.touch([e.clientX, e.clientY], 1);
  const [x, y] = wall.locate(e.clientX, e.clientY);
  wall.wave(x, y, 0.3);
  wake();
});
for (const name of ["pointerup", "pointercancel"]) addEventListener(name, (e) => (e as PointerEvent).pointerType !== "mouse" && (wall.touch(), wake()));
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
  while (cues.length && cues[0]![0] <= clock) {
    const [, act] = cues.shift()!;
    act();
  }
  if (writing) {
    const n = Math.floor((clock - writing.from) * writing.pace);
    if (n <= writing.text.length && n !== typed.length) {
      label(writing.text.slice(0, n), "lit");
      const part = n / writing.text.length;
      hero.go({ z: 0.3 + 0.68 * part, light: 1.5 - 1.15 * part, beam: 1 - 0.95 * part }, 300, 0.8);
    } else if (n > writing.text.length) {
      label(writing.text, "lit");
      key.classList.add("done");
      writing = null;
    }
  }
  suggest(dt);
  let moving = hero.step(dt);
  for (const m of [eye, power, lean, plate, ...marks, ...buds]) moving = m.step(dt) || moving;
  wall.power = power.on.on;
  wall.sheen = lean.on.x * 0.8;
  // Le trou respire, comme la lumière d'un ordinateur en veille.
  const open = hero.on.beam > 0.5 && !calm.matches;
  const breath = open ? 1 + 0.14 * Math.sin(wall.time * 1.25) : 1;
  const { light, beam } = hero.on;
  hero.on.light = light * breath;
  hero.on.beam = beam * breath;
  wall.spill = [0.0075 * hero.on.screen, 0.0088 * hero.on.screen, 0.01 * hero.on.screen];
  wall.step(dt);
  const { tx, ty } = wall.view;
  wall.view.tx = tx + lean.on.x * 0.9;
  wall.view.ty = ty - lean.on.y * 0.5;
  wall.draw();
  place();
  wall.view.tx = tx;
  wall.view.ty = ty;
  hero.on.light = light;
  hero.on.beam = beam;
  return moving || wall.busy || !!writing || playing;
}

/** Pose la page sur le mur. */
function place() {
  const [w, h] = [Math.round(plan.hole.w! * 2 * plan.unit), Math.round(2 * plan.unit)];
  if (key.offsetWidth !== w || key.offsetHeight !== h) {
    key.style.width = `${w}px`;
    key.style.height = `${h}px`;
    key.style.setProperty("--kw", `${w}px`);
    key.style.setProperty("--kh", `${h}px`);
    fitLabel();
  }
  if (scene !== 2 && scene !== 3 && scene !== 4 || key.dataset.mode !== "off") wall.lay(key, hero.on, w, h);
  const f = figure();
  if (f) {
    const [fw, fh] = plan.size;
    if (f.offsetWidth !== fw) {
      f.style.width = `${fw}px`;
      f.style.height = `${fh}px`;
      frameShot(f);
    }
    wall.lay(f, hero.on, fw, fh);
  }
  const px = plan.unit * 1.15;
  marks.forEach((m, i) => sized(steps[i]!, m.on, m.on.w * 2 * px, px));
  if (plan.phone && plate.on.z > 0.03) sized($("plate"), plate.on, 6 * plan.unit * 1.06, plan.unit * 1.06);
  if (scene === 6) after.forEach((el, i) => sized(el, marks[i + 1]!.on, marks[i + 1]!.on.w * 2 * px, px));
  if (scene === 4) buds.forEach((b, i) => sized(grown[i]!, b.on, b.on.w * 2 * plan.unit, b.on.d * 2 * plan.unit));
}

/** Réduit le texte d'une touche jusqu'à ce qu'il tienne (largeurs mesurées à plat, sans la perspective). */
function squeeze(el: HTMLElement, room: number) {
  const size = parseFloat(el.style.fontSize);
  const parts = [...el.children] as HTMLElement[];
  const wide = parts.reduce((sum, p) => sum + (p.offsetWidth ?? 1.05 * size), (parts.length - 1) * 0.6 * size);
  if (wide > room) el.style.fontSize = `${((size * room) / wide).toFixed(1)}px`;
}

function sized(el: HTMLElement, k: Key, w: number, h: number) {
  const [a, b] = [Math.round(w), Math.round(h)];
  if (el.offsetWidth !== a || el.offsetHeight !== b) {
    el.style.width = `${a}px`;
    el.style.height = `${b}px`;
    el.style.fontSize = `${Math.min(24, Math.max(13, b * (el.closest("#grow") ? (plan.phone ? 0.32 : 0.19) : plan.phone ? 0.3 : 0.235))).toFixed(1)}px`;
    squeeze(el, a * 0.92);
  }
  wall.lay(el, k, a, b);
}

/** Cadre la capture : entière sur ordinateur, sa partie la plus parlante sur téléphone. */
function frameShot(f: HTMLElement) {
  const d = data.demos.find((q) => q.slug === f.dataset.slug)!;
  const [fw, fh] = plan.size;
  const [x, top, w] = plan.phone ? d.phone : [0, 0, 1];
  /** Hauteur visible, en part de la hauteur de l'image (16:10). */
  const tall = (fh / fw) * w * 1.6;
  const y = Math.max(0, Math.min(top, 1 - tall));
  for (const p of f.querySelectorAll<HTMLElement>(".pan")) {
    p.style.width = `${100 / w}%`;
    p.style.left = `${(-100 * x) / w}%`;
    p.style.top = `${((-y * fw) / w / 1.6).toFixed(1)}px`;
  }
  const [lx, ly, lw, all] = (plan.phone && d.liftPhone) || d.lift;
  const lh = Math.min(all, y + tall - ly - 0.03);
  const lift = f.querySelector<HTMLElement>(".lift .pan")!;
  lift.style.clipPath = `inset(${ly * 100}% ${(1 - lx - lw) * 100}% ${(1 - ly - lh) * 100}% ${lx * 100}% round ${((fw / w) * 0.009).toFixed(1)}px)`;
  lift.style.transformOrigin = `${(lx + lw / 2) * 100}% ${(ly + lh / 2) * 100}%`;
  // Agrandie autant que possible, sans sortir de l'écran ; sur téléphone, au milieu.
  const zoom = Math.min(plan.phone ? 1.45 : 1.6, ((plan.phone ? 0.94 : 1.04) * w) / lw, (0.94 * tall) / lh);
  const inside = (at: number, size: number) => Math.max(size / 2 + 0.03, Math.min(1 - size / 2 - 0.03, at));
  const cx = (lx + lw / 2 - x) / w;
  const cy = (ly + lh / 2 - y) / tall;
  lift.style.setProperty("--zoom", zoom.toFixed(3));
  lift.style.setProperty("--dx", `${(((plan.phone ? 0.5 : inside(cx, (zoom * lw) / w)) - cx) * fw).toFixed(1)}px`);
  lift.style.setProperty("--dy", `${((inside(cy, (zoom * lh) / tall) - cy) * fh).toFixed(1)}px`);
}

function frame(now: number) {
  raf = 0;
  const gap = now - then;
  then = now;
  const alive = tick(Math.min(0.05, Math.max(0.001, gap / 1000)));
  rested = alive ? 0 : rested + gap / 1000;
  if (alive && gap < 400 && !settled) measure(gap);
  // Au repos, le trou respire encore une minute, à petite vitesse, puis l'image se fige.
  if (alive) wake();
  else if (rested < 60 && !calm.matches) setTimeout(wake, 45);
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
  wall.resize(W, H, scale);
}

function wake() {
  if (raf || document.hidden) return;
  if (performance.now() - then > 200) then = performance.now() - 16;
  raf = requestAnimationFrame(frame);
}

function relayout() {
  layout();
  if (!W || !H) return;
  scale = Math.min(trial ? scale : 9, devicePixelRatio || 1, plan.phone ? 2 : 1.35);
  eye.go(scene === 2 ? plan.show : scene === 3 ? plan.close : plan.rest, root.classList.contains("typing") ? 200 : 90);
  if (scene === 1 || scene >= 5) hero.go(plan.hole, 90);
  else if (scene === 2 || scene === 3) hero.go(plan.screen, 90);
  if (!power.on.on) eye.set(plan.rest);
  wall.resize(W, H, scale);
  placeSteps();
  fitLabel();
  wake();
}

wall.keys = [hero.on, plate.on, ...marks.map((m) => m.on), ...buds.map((b) => b.on)];
addEventListener("resize", relayout);
window.visualViewport?.addEventListener("resize", relayout);
document.addEventListener("visibilitychange", wake);
$("wall").addEventListener("webglcontextlost", (e) => e.preventDefault());
$("wall").addEventListener("webglcontextrestored", () => (wall.init(), relayout()));

// Un logiciel différent à chaque visite.
let visit = 0;
try {
  visit = Number(localStorage.getItem("visit")) || 0;
  localStorage.setItem("visit", String(visit + 1));
} catch {
  // Stockage bloqué : le premier logiciel convient.
}
choose(visit);
const another = () => {
  play(false);
  if (scene !== 2) show(2);
  stage.classList.remove("shown", "lifted");
  hero.go({ screen: 0 }, 500);
  cues = [
    [clock + 0.26, () => (choose(++visit), place())],
    [clock + 0.34, () => (stage.classList.add("shown"), hero.go({ screen: 1 }, 40), wall.wave(0, plan.screen.y!, 0.35, plan.screen.w! - 1, plan.screen.d!))],
  ];
  wake();
};
for (const b of stage.querySelectorAll(".another")) b.addEventListener("click", another);

layout();
hero.set({ ...plan!.hole, z: H0, light: 0, beam: 0 });
root.classList.toggle("flat", !wall.gl);
relayout();
power.go({ on: 1 }, 26);
document.fonts?.ready.then(fitLabel);
/** Un lien peut porter le bouton d'un prospect, déjà écrit : /fr/#Relancer les impayés */
function fromLink() {
  let wish = "";
  try {
    wish = decodeURIComponent(location.hash.slice(1)).trim().slice(0, 60);
  } catch {
    // Adresse mal formée : on l'ignore.
  }
  if (!wish) return false;
  input.value = wish;
  key.classList.add("full");
  reading();
  play(false);
  show(5);
  return true;
}
addEventListener("hashchange", fromLink);

if (!fromLink()) {
  if (calm.matches) show(5);
  else {
    playing = true;
    controls();
    show(1);
  }
}
root.classList.add("ready");
