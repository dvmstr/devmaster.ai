/**
 * L'accueil. La page s'ouvre sur un planning Excel ; le nom « Devmaster » passe dessus, et laisse derrière lui le logiciel
 * (pass.ts). On peut alors déplacer une affectation (schedule.ts), tirer le nom pour revoir l'Excel, le tirer à fond pour en
 * faire venir un autre, puis ouvrir le sien. Avec « réduire les animations », ou au retour d'une autre page, on arrive
 * directement au logiciel.
 */
import type { Illisible } from "./lire";
import { Pass, type Fold } from "./pass";
import { schedule, type Change } from "./schedule";
import { frame, paint, type Cell, type Sheet } from "./sheet";
import type { Words } from "./views";

interface Example {
  file: string;
  formula: string;
  tabs: string[];
  rows: string[][];
  /** La couleur de certains mots. */
  colors: Record<string, string>;
}
interface Data {
  sheet: {
    file: string;
    formula: string;
    tabs: string[];
    heading: string;
    days: string[];
    team: [old: string, name: string, told: string][];
    plan: string[];
    cells: string[][];
    closed: string;
    rule: { note: string; label: string; told: string; no: string };
    notes: [row: number, col: number, text: string, look: string][];
  };
  /** D'autres Excel, qu'on fait venir en tirant le nom : lus et compris comme le fichier d'un visiteur. */
  more: Example[];
  yours: { title: string; text: string[]; talk: string; again: string; message: string };
  app: Words;
  errors: Record<Illisible["raison"], string>;
  send: string;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const app = $("app");
const main = stage.querySelector("main")!;
const rule = $<HTMLInputElement>("rule");
const line = app.querySelector<HTMLElement>(".rule")!;
const bubble = $("toast");
const before = $("before");
const canvas = before.querySelector("canvas")!;
const name = $("brand");
const week = app.querySelector<HTMLElement>(".week")!;
const all = (selector: string) => [...week.querySelectorAll<HTMLElement>(selector)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- La semaine ----------

const HOLIDAYS = ["1-1", "1-5", "8-5", "14-7", "15-8", "1-11", "11-11", "25-12"];
const day = (from: Date, n: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n);
const off = (d: Date) => HOLIDAYS.includes(`${d.getDate()}-${d.getMonth() + 1}`);
/** Son numéro : celui de l'année où tombe son jeudi. */
const weekNumber = (monday: Date) => {
  const thursday = day(monday, 3);
  return Math.ceil(((+thursday - +new Date(thursday.getFullYear(), 0, 1)) / 864e5 + 1) / 7);
};
const now = new Date();
/** Une semaine ordinaire, sans jour férié : celle-ci, ou la prochaine. */
let monday = day(now, -((now.getDay() + 6) % 7) + ([0, 6].includes(now.getDay()) ? 7 : 0));
while ([0, 1, 2, 3, 4].some((i) => off(day(monday, i)))) monday = day(monday, 7);
/** « {w} » : la semaine, « {w-1} » : la précédente, « {0} » : le lundi, « {m} » : le mois, « {d3} » : le jeudi, en entier ; `back` semaines plus tôt. */
const fill = (t: string, back = 0) =>
  t.replace(/\{(w(?:-\d)?|m|d?\d)\}/g, (_, k: string) => {
    if (k[0] === "w") return String(weekNumber(day(monday, -7 * (back + (Number(k.slice(2)) || 0)))));
    const date = day(monday, (k === "m" ? 2 : Number(k.slice(-1))) - 7 * back);
    if (k[0] === "d") return date.toLocaleDateString(root.lang === "en" ? "en-GB" : root.lang, { day: "numeric", month: "short" });
    return String(k === "m" ? date.getMonth() + 1 : date.getDate());
  });

// ---------- L'Excel d'avant ----------

const RAW: Record<string, string> = { p: "#00b0f0", l: "#ffc000", h: "#b1a0c7", e: "#92d050", o: "#bfbfbf" };
const { sheet: old } = data;
/** La ligne où la règle est griffonnée, sous l'équipe. */
const NOTE = 4;
/** Ce qui traîne autour du tableau : « NE PAS TRIER », un mot de passe… */
const notes = old.notes.map(([r, c, t, look]): [number, number, Cell] => [
  r,
  c,
  { t, bold: look.includes("b"), italic: look.includes("i"), ink: look.includes("r") ? "#c00000" : look.includes("i") ? "#808080" : undefined, bg: look.includes("y") ? "#ffff00" : undefined },
]);
/** Ce qui recouvre la page, et les éléments de la page qui s'y cachent. */
interface Past {
  sheet: Sheet;
  folds: Fold[];
  /** La hauteur où le nom ralentit : juste au-dessus de la première ligne du logiciel. */
  mid: number;
}
/** La place d'un élément dans l'écran. */
const place = (el: HTMLElement) => {
  const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
  return { x: b.x - a.x, y: b.y - a.y, w: b.width, h: b.height };
};
/** Ce qui est juste au-dessus du logiciel attend que le nom l'ait dépassé : il ralentit à cette hauteur. */
const later = (el: HTMLElement): Fold => ({ el, line: place(el).y - 6, dy: 8, fade: true });
/**
 * Notre planning. Chaque colonne du tableau est exactement au-dessus de celle du logiciel, et l'équipe à la même hauteur :
 * rien ne traverse l'écran, le tableau s'ouvre sur place.
 */
function ours(): Past {
  const { left, top, high: usual } = frame(root.clientWidth);
  const [people, dates] = [all(".who").map(place), all(".day").map(place)];
  const middle = people[1]!.y + people[1]!.h / 2;
  const first = Math.max(2, Math.round((middle - top) / usual - 1.5));
  const high = (middle - top) / (first + 1.5);
  // Sur un grand écran, il reste de la place à gauche : une colonne de plus.
  const aside = people[0]!.x - left > 60 ? 1 : 0;
  const start = aside ? people[0]!.x - 8 : left;
  const widths = [...(aside ? [start - left] : []), dates[0]!.x - start, ...dates.map((d) => d.w), root.clientWidth < 700 ? 60 : 132];
  const rows: (Cell | undefined)[][] = Array.from({ length: first + 40 }, () => []);
  const put = (r: number, c: number, cell: Cell) => r + first >= 0 && c + aside >= 0 && (rows[r + first]![c + aside] = cell);

  // Les semaines passées sont restées au-dessus, comme dans tous les plannings. La dernière est pareille : à mi-passage, on
  // compare la même équipe aux mêmes endroits.
  for (let back = 0, r = 0; r > -first - 3; back++, r -= 8) {
    put(r - 2, 0, { t: fill(old.heading, back), bold: true });
    old.days.forEach((t, c) => put(r - 1, c + 1, { t: fill(t, back), bg: "#d9e1f2", bold: true, center: true }));
    old.team.forEach(([t], i) => {
      put(r + i, 0, { t, bold: i % 2 === 0 });
      old.days.forEach((_, c) => {
        const turn = Math.max(0, back - 1);
        const [a, b] = [(i + turn) % 3, (c + 2 * turn) % 5];
        const closed = off(day(monday, c - 7 * back));
        put(r + i, c + 1, closed ? { t: old.closed, bg: RAW.o, center: true } : { t: old.cells[a]![b]!, bg: RAW[old.plan[a]![b]!], center: (a + b) % 3 > 0 });
      });
    });
  }
  put(NOTE, 0, { t: old.rule.note, bold: true, ink: "#c00000" });
  for (const [r, c, cell] of notes) put(r, c, cell);

  /** Un élément, replié dans la ligne `r`. */
  const fold = (el: HTMLElement, r: number, how: Partial<Fold> = {}): Fold => {
    const at = place(el);
    const line = top + (first + r + 0.5) * high;
    return { el, line, dy: line - at.y - at.h / 2, ...how };
  };
  return {
    sheet: { file: fill(old.file), formula: old.formula, tabs: old.tabs.map((t) => fill(t)), widths, rows, high },
    mid: place(all(".job")[0]!).y - 24,
    folds: [
      ...all(".day").map(later),
      ...all(".who").map((el, r) => fold(el, r)),
      ...all(".job").map((el) => fold(el, +el.dataset.r!, { trim: (el.offsetHeight - high + 1) / 2 })),
      fold(line.querySelector("span")!, NOTE),
      fold(rule, NOTE, { fade: true }),
      { el: main.querySelector<HTMLElement>(".act")!, line: place($("go")).y, dy: 14, fade: true },
    ],
  };
}

// ---------- Le passage ----------

/** L'Excel dont vient ce qu'on voit : notre planning, un autre exemple, ou le fichier du visiteur. */
let past = ours;
let pass: Pass | undefined;
/** Pose cet Excel sur la page ; `open` : le nom est déjà en haut, on va le tirer. */
function cover(open = false) {
  pass?.land();
  const { sheet, folds, mid } = past();
  const full = stage.clientHeight - (root.clientWidth < 700 ? 44 : 60);
  paint(canvas, root.clientWidth, full, sheet);
  return (pass = new Pass({ paper: before, light: $("light"), name, full, mid, folds, open }));
}
/** Installe un logiciel derrière : le planning de l'accueil, ou l'application faite avec un fichier. */
function install(el: HTMLElement, from: () => Past) {
  main.classList.toggle("full", el !== week);
  app.replaceChildren(...(el === week ? [week, line] : [el]), bubble);
  bubble.classList.remove("on");
  past = from;
}
/** L'application qu'on fait avec un fichier, sur cet appareil. Elle se déplie sur place, quand le nom passe. */
async function make(source: File | Example) {
  const { open } = await import("./open");
  const ours = "rows" in source ? source : undefined;
  const file = "rows" in source ? new File([source.rows.map((r) => fill(r.join(";"))).join("\r\n")], source.file) : source;
  const { el, sheet } = await open(file, data.app, root.lang, toast, ours?.colors);
  if (ours) {
    Object.assign(sheet, { formula: ours.formula, tabs: ours.tabs });
    for (const [r, c, cell] of notes) if (r > NOTE) (sheet.rows[ours.rows.length + r - NOTE] ??= [])[c] = cell;
  }
  const some = (selector: string) => [...el.querySelectorAll<HTMLElement>(selector)].slice(0, 90);
  const from = (): Past => ({
    sheet,
    mid: place(some(".who, .rows")[0]!).y - 24,
    folds: [
      ...some(".day, .top > *").map(later),
      ...some(".who, .job, .rows li").map((el) => {
        const { y, h } = place(el);
        return { el, line: y + h * 0.7, dy: -14, fade: true };
      }),
    ],
  });
  return [el, from] as const;
}

let busy = false;
/** Le visiteur a ouvert le sien : on n'en montre plus d'autre. */
let own = false;
let turn = 0;
/** L'Excel recouvre tout ; un autre prend sa place, et le nom laisse derrière lui un autre logiciel. */
async function another() {
  if (busy) return;
  busy = true;
  team.touched = true;
  const next = (turn + 1) % (data.more.length + 1);
  const example = own ? undefined : data.more[next - 1];
  const made = example && make(example).catch(() => undefined);
  if (!calm.matches) {
    const p = pass?.at ? pass : cover(true);
    await p.fall();
    // Repris en main entre-temps : on le laisse.
    if (p.at < p.full) return void (busy = false);
  }
  if (!own) {
    turn = next;
    const [el, from] = (await made) ?? [week, ours];
    install(el, from);
    canvas.animate({ opacity: [0, 1] }, { duration: calm.matches ? 0 : 240, easing: "ease-out" });
  }
  const p = cover();
  await wait(calm.matches ? 1600 : 900);
  if (calm.matches) p.land();
  else await p.rise();
  busy = false;
}

// ---------- Le logiciel ----------

let bye = 0;
function toast(text: string) {
  bubble.textContent = text;
  bubble.classList.add("on");
  clearTimeout(bye);
  bye = window.setTimeout(() => bubble.classList.remove("on"), 2400);
}
/** La règle de la maison : la première et la troisième personne ne vont jamais au même endroit le même jour. */
const [ONE, OTHER] = [0, 2];
function together(next: Change = new Map()) {
  const where = new Map<string, string>();
  for (const j of team.jobs) {
    const { r, c } = next.get(j) ?? { r: +j.dataset.r!, c: +j.dataset.c! };
    for (let d = c; d < c + +j.dataset.n!; d++) where.set(`${r}-${d}`, j.dataset.k!);
  }
  return [0, 1, 2, 3, 4].some((d) => where.has(`${ONE}-${d}`) && where.get(`${ONE}-${d}`) === where.get(`${OTHER}-${d}`));
}
let hush = false;
const team = schedule(
  week,
  { rows: 3, days: 5 },
  (rows) => {
    navigator.vibrate?.(10);
    if (!hush) toast(old.team[rows[0]!]![2]);
  },
  (next) => {
    const no = rule.checked && together(next);
    if (no && !hush) toast(old.rule.no);
    return no;
  },
);
line.addEventListener("pointerdown", () => (team.touched = true));
/** L'interrupteur : s'ils sont ensemble, le logiciel cherche l'échange qui les sépare, et prévient. */
rule.addEventListener("change", () => {
  if (!rule.checked || !together()) return;
  hush = true;
  const at = (j: HTMLElement) => ({ r: +j.dataset.r!, c: +j.dataset.c!, n: +j.dataset.n! });
  const done = team.jobs.some((j) => {
    const { r, c, n } = at(j);
    if (r !== ONE && r !== OTHER) return false;
    return team.jobs.some((o) => at(o).c === c && at(o).n === n && at(o).r !== r && o.dataset.k !== "o" && (j.classList.add("held"), team.move(j, at(o).r, c)));
  });
  hush = false;
  if (done) toast(old.rule.told);
});

// ---------- Le nom se tire ----------

$("replay").addEventListener("click", another);
/** L'Excel revient sous le doigt. Tiré à fond, ou simplement touché, le nom en ramène un autre. */
name.addEventListener("pointerdown", (e) => {
  if (e.button || calm.matches) return;
  team.touched = true;
  if (!pass?.at) cover(true);
  pass!.hold(e, () => !busy && !!another());
});

// ---------- Le fichier du visiteur ----------

const choose = $<HTMLDialogElement>("choose");
const input = $<HTMLInputElement>("file");
function ask() {
  $("wrong").textContent = "";
  choose.showModal();
}
/** Son tableau, puis son logiciel. */
async function mine(file: File) {
  while (busy) await wait(60);
  busy = true;
  team.touched = true;
  choose.classList.add("busy");
  try {
    const [el, from] = await make(file);
    own = true;
    choose.close();
    dress(file.name);
    install(el, from);
    if (calm.matches) return;
    // Le noir, son Excel, puis le nom qui passe.
    main.style.visibility = "hidden";
    const p = cover();
    await before.animate({ opacity: [0, 1] }, { duration: 260, easing: "ease-out" }).finished;
    main.style.visibility = "";
    await wait(700);
    await p.rise();
  } catch (e) {
    const why = (e as Partial<Illisible>).raison;
    if (!why) console.error(e);
    $("wrong").textContent = data.errors[why ?? "casse"];
    if (!choose.open) choose.showModal();
  } finally {
    busy = false;
    choose.classList.remove("busy");
    input.value = "";
  }
}
/** La page parle maintenant de lui. */
function dress(file: string) {
  main.querySelector("h1")!.textContent = data.yours.title;
  main.querySelectorAll(".lead > span").forEach((s, i) => (s.textContent = data.yours.text[i]!));
  app.removeAttribute("aria-label");
  const talk = document.createElement("a");
  Object.assign(talk, { className: "go", textContent: data.yours.talk, href: data.send + encodeURIComponent(data.yours.message.replace("{file}", () => file.replace(/\p{Surrogate}/gu, ""))) });
  if (talk.protocol === "https:") Object.assign(talk, { target: "_blank", rel: "noopener" });
  const again = document.createElement("button");
  Object.assign(again, { type: "button", className: "again", textContent: data.yours.again });
  again.addEventListener("click", ask);
  main.querySelector(".act")!.replaceChildren(talk, again);
}
$("go").addEventListener("click", ask);
input.addEventListener("change", () => input.files?.[0] && mine(input.files[0]));
// Toucher à côté du panneau le ferme.
choose.addEventListener("click", (e) => e.target === choose && choose.close());
// Sur ordinateur, on peut aussi déposer le fichier n'importe où.
for (const name of ["dragover", "dragleave", "drop"] as const)
  addEventListener(name, (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    root.classList.toggle("drop", name === "dragover");
    if (name === "drop" && e.dataTransfer.files[0]) mine(e.dataTransfer.files[0]);
  });

// ---------- L'arrivée ----------

const back = performance.getEntriesByType("navigation").some((n) => (n as PerformanceNavigationTiming).type === "back_forward");
async function start() {
  if (calm.matches || back) return root.classList.add("ready");
  await Promise.race([document.fonts?.ready, wait(400)]);
  const p = cover();
  root.classList.add("ready");
  // Pressé ? Toucher l'écran, ou une touche, termine le passage.
  const skip = new AbortController();
  for (const type of ["pointerdown", "keydown", "wheel"]) addEventListener(type, (e) => e.target !== name && p.finish(), { signal: skip.signal, passive: true });
  await wait(700);
  await p.rise();
  skip.abort();
  // Un premier geste, tout seul : on voit que ce n'est pas une image.
  await wait(1200);
  if (!team.touched && !rule.checked && !choose.open && !p.at) rule.click();
}
// La fenêtre change de taille en plein passage : on se pose tout de suite.
addEventListener("resize", () => pass?.at && pass.land());
start();
