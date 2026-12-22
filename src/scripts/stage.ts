/*
 * La scène de la page d'accueil. Le champ tape ce qui fait perdre du temps à une entreprise, puis le voile se
 * lève sur le logiciel qui l'a réglé. De temps en temps le voile reste posé : c'est le tour du visiteur, dans
 * ce même champ. Le voile lui-même est dans veil.ts ; ici, seulement l'ordre des choses.
 */
import { createVeil, type Veil } from "./veil";

interface Slide {
  industry: string;
  phrase: string;
  avif: string;
  webp: string;
}
interface Data {
  slides: Slide[];
  sizes: string;
  note: string;
  phrase: string;
  yours: [string, string];
  done: [string, string];
  message: string;
  subject: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const data = JSON.parse($("data").textContent!) as Data;
const { slides } = data;
const page = $("page");
const slab = $("slab");
const floor = $("floor");
const ghost = $("ghost");
const caption = $("caption");
const need = $<HTMLTextAreaElement>("need");
const dock = $<HTMLFormElement>("dock");
const toggle = $<HTMLButtonElement>("toggle");
const next = $<HTMLButtonElement>("next");

/** Après tant de logiciels, le voile reste posé, pour le visiteur : dès le premier, puis tous les trois. */
let untilYours = 1;
const READING = 5200;

/* ------------------------------------------------------------------ Le temps */

/** Un tour de scène ; il s'arrête dès qu'un autre commence. */
let turn = 0;
let index = 0;
let seen = 0;
let paused = false;
/** « Suivant » a été demandé : ce qui est en cours s'abrège, puis on enchaîne. */
let skip = false;
/** Le prochain logiciel dévoilé l'est à la demande du visiteur : on l'annonce aux lecteurs d'écran. */
let asked = false;
let waiting = false;
let wake: (() => void) | undefined;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Ce qui retient la scène : la pause, le champ en cours d'écriture, un onglet caché. */
const held = () => paused || document.hidden || document.activeElement === need || need.value !== "";
/** Laisse le temps de lire, puis attend que rien ne retienne la scène. « Suivant » passe outre. */
async function linger(ms: number) {
  if (!skip) await Promise.race([wait(ms), new Promise<void>((done) => (wake = done))]);
  waiting = true;
  while (held() && !skip) await new Promise<void>((done) => (wake = done));
  waiting = skip = false;
  wake = undefined;
}
const nudge = () => {
  if (waiting && !held()) wake?.();
};

/* ------------------------------------------------------------------ Les logiciels */

const first = slab.querySelector("img");
const loaded = new Map<number, Promise<HTMLImageElement>>();
/** Charge un visuel au format que ce navigateur a déjà choisi pour le premier, et l'attend décodé. */
function picture(i: number): Promise<HTMLImageElement> {
  let ready = loaded.get(i);
  if (!ready) {
    let img = first!;
    if (i !== 0) {
      img = new Image();
      img.alt = "";
      img.sizes = data.sizes;
      img.srcset = first!.currentSrc.endsWith(".avif") ? slides[i]!.avif : slides[i]!.webp;
    }
    const made = img;
    ready = made.decode().then(() => made);
    ready.catch(() => loaded.delete(i));
    loaded.set(i, ready);
  }
  return ready;
}
/** Pose l'image dans l'écran, et la même au sol, en reflet. */
function place(img: HTMLImageElement) {
  // Le premier visuel reste dans son <picture> : l'en sortir le ferait télécharger une seconde fois.
  slab.replaceChildren(img.closest("picture") ?? img);
  const mirror = new Image();
  mirror.alt = "";
  mirror.src = img.currentSrc;
  floor.replaceChildren(mirror);
}
/** Sous le voile, plus rien : ce qui vient n'existe pas encore. */
const empty = () => [slab, floor].forEach((element) => element.replaceChildren());
function say([strong, soft]: readonly [string, string]) {
  if (!caption) return;
  if (asked) $("status").textContent = `${strong}. ${soft}`;
  asked = false;
  caption.firstElementChild!.textContent = strong;
  caption.lastElementChild!.textContent = soft;
  delete caption.dataset.off;
}
const hush = () => (caption.dataset.off = "");

async function type(phrase: string, alive: () => boolean) {
  const pace = /[\u3400-\u9fff]/.test(phrase) ? 80 : 27;
  page.dataset.ghost = "";
  for (let i = 1; i <= phrase.length && alive() && !skip; i++) {
    ghost.textContent = phrase.slice(0, i);
    await wait(pace * (0.6 + Math.random() * 0.8) + (/[,，:]/.test(phrase[i - 1]!) ? 140 : 0));
  }
  if (alive()) ghost.textContent = phrase;
  skip = false;
}
function untype() {
  ghost.textContent = "";
  delete page.dataset.ghost;
}

/* ------------------------------------------------------------------ La scène */

/** Un tour commence toujours voile posé. */
async function play(veil: Veil) {
  const me = ++turn;
  const alive = () => me === turn;
  skip = false;

  while (alive()) {
    if (seen === untilYours) {
      seen = 0;
      untilYours = 3;
      await type(data.phrase, alive);
      if (!alive()) return;
      say(data.yours);
      await linger(READING);
      if (!alive()) return;
      hush();
      continue;
    }

    const slide = slides[index]!;
    const image = picture(index).catch(() => null);
    index = (index + 1) % slides.length;
    await type(slide.phrase, alive);
    const [img] = await Promise.all([image, wait(420)]);
    if (!alive()) return;
    if (!img) {
      // Visuel injoignable : on passe au suivant, sans insister.
      await wait(1500);
      continue;
    }
    place(img);
    await wait(60);
    if (!alive()) return;
    setTimeout(() => alive() && (page.dataset.lit = ""), 700);
    await veil.lift();
    if (!alive()) return;
    say([slide.industry, data.note]);
    seen++;
    void picture(index).catch(() => null);
    await wait(900);
    if (!alive()) return;
    untype();

    await linger(READING);
    if (!alive()) return;
    hush();
    delete page.dataset.lit;
    await veil.cover();
    if (alive()) empty();
  }
}

/** Sans voile (animations réduites, pas de WebGL) : un logiciel à la fois, au rythme du visiteur. */
function still() {
  turn++;
  untype();
  page.dataset.state = "static";
  page.dataset.still = "";
  delete page.dataset.lit;
  for (const element of [slab, floor]) element.removeAttribute("style");
  toggle.hidden = true;
  next.hidden = slides.length < 2;
  const put = async (i: number) => {
    const img = await picture(i).catch(() => null);
    if (!img || i !== index) return;
    place(img);
    say([slides[i]!.industry, data.note]);
  };
  void put((index = 0));
  next.onclick = () => {
    asked = true;
    void put((index = (index + 1) % slides.length));
  };
}

/* ------------------------------------------------------------------ Le champ */

const filled = () => dock.toggleAttribute("data-filled", need.value !== "");
filled();
need.addEventListener("input", filled);
need.addEventListener("blur", () => setTimeout(nudge, 200));
need.addEventListener("keydown", (e) => {
  // 229 : Entrée qui valide un mot chinois dans Safari, pas l'envoi.
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    dock.requestSubmit();
  }
});
document.addEventListener("visibilitychange", nudge);

const message = () => need.value.trim() || data.message;
const mail = $<HTMLAnchorElement>("mail");
const mailto = () => `${mail.href.split("?")[0]}?subject=${encodeURIComponent(data.subject)}&body=${encodeURIComponent(message())}`;

let veil: Veil | null = null;
/** Le message est parti : le voile retombe sur le logiciel à venir. */
async function thank() {
  const me = ++turn;
  untype();
  $("status").textContent = data.done.join(" ");
  say(data.done);
  if (!veil || page.dataset.state !== "live") return;
  delete page.dataset.lit;
  await veil.cover();
  // Entre-temps, le visiteur a pu repartir, ou la carte graphique lâcher.
  if (me !== turn || page.dataset.state !== "live") return;
  empty();
  page.dataset.state = "done";
}

mail.addEventListener("click", () => {
  mail.href = mailto();
  void thank();
});
dock.addEventListener("submit", (e) => {
  if (dock.action.startsWith("mailto:")) {
    e.preventDefault();
    location.href = mailto();
  } else if (need.value.trim() === "") {
    // Champ vide : un message de départ part à sa place, sans s'afficher.
    need.value = data.message;
    setTimeout(() => {
      need.value = "";
      filled();
    });
  }
  void thank();
});

/* ------------------------------------------------------------------ Départ */

if (first) {
  const upright = matchMedia("(max-width: 640px), (max-aspect-ratio: 1/1)");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    page.dataset.state = "live";
    veil = createVeil({
      canvas: $<HTMLCanvasElement>("veil"),
      slab,
      floor,
      stage: $("stage"),
      tall: () => upright.matches,
      // Tiré vers le haut, le voile s'éteint avant les mots : sous le titre au téléphone, sous le menu ailleurs.
      above: () => {
        const top = page.getBoundingClientRect().top;
        const bottom = (upright.matches ? document.querySelector("h1")! : document.querySelector("header")!).getBoundingClientRect().bottom - top;
        return upright.matches ? { bottom, soft: 18 } : { bottom: bottom * 0.85, soft: bottom * 0.4 };
      },
      lost: still,
    });
  }
  if (!veil) still();
  else {
    const stageVeil = veil;
    hush();
    toggle.hidden = next.hidden = false;
    toggle.onclick = () => {
      paused = !paused;
      page.toggleAttribute("data-paused", paused);
      toggle.setAttribute("aria-label", (paused ? toggle.dataset.play : toggle.dataset.pause)!);
      nudge();
    };
    next.onclick = () => {
      if (page.dataset.state === "done") {
        page.dataset.state = "live";
        $("status").textContent = "";
        hush();
        void play(stageVeil);
        return;
      }
      asked = skip = true;
      wake?.();
    };
    void play(stageVeil);
  }
}
