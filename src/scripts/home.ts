/**
 * L'accueil. La page s'ouvre sur un Excel ; le nom « Devmaster » passe dessus, et laisse derrière lui le logiciel qu'on en
 * fait (pass.ts). On en choisit un autre, on tire le nom pour revoir le tableau, puis on ouvre le sien : un exemple et le
 * fichier d'un visiteur suivent exactement le même chemin (open.ts). Avec « réduire les animations », ou au retour d'une
 * autre page, on arrive directement au logiciel.
 */
import type { App } from "./app";
import { drawing, type Example } from "./examples";
import type { Illisible } from "./lire";
import { Pass, type Fold } from "./pass";
import { paint, type Sheet } from "./sheet";

interface Data {
  examples: Example[];
  /** Le titre, une fois qu'il a ouvert le sien ; les deux boutons, alors. */
  yours: [string, string, string];
  again: string;
  after: string;
  errors: Record<Illisible["raison"] | "reseau", string>;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const data: Data = JSON.parse($("data").textContent!);
const root = document.documentElement;
const stage = $("stage");
const main = stage.querySelector("main")!;
const h1 = main.querySelector("h1")!;
const place = $("app");
const before = $("before");
const canvas = before.querySelector("canvas")!;
const name = $("brand");
const files = [...document.querySelectorAll<HTMLButtonElement>("#files button")];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const load = () => import("./open");

// ---------- Le passage ----------

/** L'Excel dont vient ce qu'on voit, et l'application qui en sort. */
let sheet: Sheet;
let app: App | undefined;
let pass: Pass | undefined;
const box = (el: HTMLElement) => {
  const [a, b] = [stage.getBoundingClientRect(), el.getBoundingClientRect()];
  return { y: b.y - a.y, h: b.height };
};
/** Ce qui attend que le nom soit passé, puis prend sa place. */
const folds = (): Fold[] =>
  [...main.querySelectorAll<HTMLElement>("#files, .act")].map((el) => {
    const { y, h } = box(el);
    return { el, line: y + Math.min(h * 0.6, 90), dy: 18, fade: true };
  });
/** Pose l'Excel sur la page ; `open` : le nom est déjà en haut, on va le tirer. */
function cover(open = false) {
  pass?.land();
  scrollTo(0, 0);
  const full = stage.clientHeight - (root.clientWidth < 700 ? 44 : 60);
  paint(canvas, root.clientWidth, full, sheet);
  return (pass = new Pass({ paper: before, light: $("light"), name, full, mid: box(place).y - 18, folds: folds(), open }));
}

// ---------- Un Excel, puis son logiciel ----------

const options = (source: Example | File) => ("key" in source ? { title: source.name, apart: source.apart } : {});
let busy = false;
let turn = 0;
/** Le visiteur a ouvert le sien. */
let own = false;
const mark = () => files.forEach((b, i) => b.setAttribute("aria-pressed", String(!own && i === turn)));

/**
 * L'Excel choisi descend sur la page ; derrière lui son logiciel s'installe ; le nom remonte et le découvre. `ready` : le
 * fichier est lu, on y va.
 */
async function show(source: Example | File, ready?: () => void) {
  while (busy) await wait(60);
  busy = true;
  try {
    const { read, mount } = await load();
    const { content, picture } = await read(source, root.lang, root.clientWidth);
    ready?.();
    sheet = picture;
    if (!calm.matches) await cover(true).fall();
    app?.close();
    app = mount(place, content, root.lang, options(source));
    if (calm.matches) return;
    const p = cover();
    await wait(600);
    await p.rise();
  } finally {
    busy = false;
  }
}
function pick(i: number) {
  if (busy || (i === turn && !own)) return;
  [turn, own] = [i, false];
  title();
  mark();
  void show(data.examples[i]!).catch(console.error);
}
files.forEach((b, i) => b.addEventListener("click", () => pick(i)));

/** Toucher « Excel » dans le titre, ou tirer le nom à fond : le suivant. Le visiteur, lui, revoit le sien. */
async function another() {
  if (busy) return;
  if (!own) return pick((turn + 1) % files.length);
  busy = true;
  const p = pass?.at ? pass : cover(true);
  if (!calm.matches) await p.fall();
  await wait(900);
  if (calm.matches) p.land();
  else await p.rise();
  busy = false;
}
/** L'Excel revient sous le doigt ; on lâche, le nom remonte. */
name.addEventListener("pointerdown", (e) => {
  if (e.button || calm.matches || !sheet) return;
  if (!pass?.at) cover(true);
  pass!.hold(e, () => !busy && (void another(), true));
});

/** La phrase et les boutons parlent de tout le monde, ou de lui ; le mot « Excel » reste un bouton. */
const words = h1.innerHTML;
const [first, second] = [$("try"), $("talk-open")];
const labels = [first.textContent!, second.textContent!] as const;
function title() {
  h1.innerHTML = words;
  const button = h1.querySelector("button")!;
  button.addEventListener("click", another);
  if (own) h1.replaceChildren(data.yours[0], button, data.yours[2]);
  // Après son essai, la suite est de nous parler : les deux portes échangent leur place.
  main.classList.toggle("tried", own);
  const [a, b] = own ? [data.again, data.after] : labels;
  first.textContent = a;
  second.textContent = b;
}
title();

// ---------- Les deux panneaux : son fichier, et nous parler ----------

const choose = $<HTMLDialogElement>("choose");
const talk = $<HTMLDialogElement>("talk");
const input = $<HTMLInputElement>("file");
for (const [opener, dialog] of [[first, choose], [second, talk]] as const)
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    $("wrong").textContent = "";
    dialog.showModal();
    // Le temps de choisir un fichier, de quoi le lire est arrivé.
    if (dialog === choose) load().catch(() => {});
  });
// Toucher à côté ferme.
for (const dialog of [choose, talk]) dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());

async function mine(file: File) {
  choose.classList.add("busy");
  try {
    await show(file, () => {
      own = true;
      choose.close();
      title();
      mark();
      place.focus({ preventScroll: true });
    });
  } catch (e) {
    // Un refus prévu, un module qui n'est pas arrivé, ou un vrai défaut de notre part.
    const { raison } = e as Partial<Illisible>;
    if (!raison) console.error(e);
    $("wrong").textContent = data.errors[raison ?? (/import|module|fetch/i.test(String(e)) ? "reseau" : "casse")];
    if (!choose.open) choose.showModal();
  } finally {
    choose.classList.remove("busy");
    input.value = "";
  }
}
input.addEventListener("change", () => input.files?.[0] && mine(input.files[0]));
// Sur ordinateur, on peut aussi déposer le fichier n'importe où.
for (const type of ["dragover", "dragleave", "drop"] as const)
  addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    root.classList.toggle("drop", type === "dragover");
    if (type === "drop" && e.dataTransfer.files[0]) mine(e.dataTransfer.files[0]);
  });

// ---------- L'arrivée ----------

async function start() {
  const back = performance.getEntriesByType("navigation").some((n) => (n as PerformanceNavigationTiming).type === "back_forward");
  // Le script a trop tardé, et la page s'est montrée seule : on ne la recouvre pas.
  const late = getComputedStyle(main).opacity === "1";
  const example = data.examples[0]!;
  if (calm.matches || back || late) {
    root.classList.add("ready");
    const { read, mount } = await load();
    const { content, picture } = await read(example, root.lang, root.clientWidth);
    sheet = picture;
    app = mount(place, content, root.lang, options(example));
    return;
  }
  busy = true;
  sheet = drawing(example, root.lang, root.clientWidth);
  cover();
  root.classList.add("ready");
  // Pressé ? Toucher l'écran, défiler, ou une touche, termine le passage.
  const skip = new AbortController();
  for (const type of ["pointerdown", "keydown", "wheel"]) addEventListener(type, (e) => e.target !== name && pass!.finish(), { signal: skip.signal, passive: true });
  try {
    const [{ read, mount }] = await Promise.all([load(), wait(700)]);
    app = mount(place, (await read(example, root.lang, root.clientWidth)).content, root.lang, options(example));
  } catch (e) {
    console.error(e);
  }
  if (pass!.at) await cover().rise();
  skip.abort();
  busy = false;
}
/** L'écran change vraiment de taille en plein passage : on se pose tout de suite. (Safari prévient aussi quand sa barre se replie.) */
let size = [innerWidth, stage.clientHeight].join();
addEventListener("resize", () => {
  const next = [innerWidth, stage.clientHeight].join();
  if (next !== size && pass?.at) pass.land();
  size = next;
});
void start();
