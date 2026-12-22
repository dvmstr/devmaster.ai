/*
 * Ce qui répond au visiteur : le prénom qu'il écrit dans le titre et qui change toute la page, jusqu'au message ; la
 * lumière qu'il peut tirer pour faire passer la journée ; les vrais logiciels à ouvrir. L'heure elle-même est posée par
 * hour.js, avant le premier affichage. Rien ne tourne en continu.
 */
declare global {
  interface Window {
    /** Met la page à cette heure-là. Renvoie ce que fait la personne, et la durée de la traversée de la lumière (h). */
    showHour(date: Date, clock?: boolean): [text: string, length: number];
  }
}

interface Sentence {
  name: string;
  away: string;
  here: string;
  lead: string[];
}
interface Data {
  hero: Sentence & { hereNamed: string; leadNamed: string[]; you: Sentence & { words: string[]; status: string } };
  contact: Record<"button" | "buttonNamed" | "buttonYou" | "message" | "messageYou" | "messageEmpty", string>;
  /** L'espace entre le nom et la suite (rien en chinois). */
  gap: string;
  /** Début des liens : WhatsApp (l'e-mail en chinois), et l'e-mail. Le message s'ajoute au bout. */
  send: string;
  mailto: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelectorAll<T>(selector);
const data = JSON.parse($("data").textContent!) as Data;
const { hero, contact } = data;
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ Le prénom */

const who = $<HTMLInputElement>("who");
let name = "";
let you = false;

/** Des lettres, et ce qui les relie. Un prénom prend ses majuscules ; une fonction (« le chef d'atelier »), aucune. */
function tidy(raw: string) {
  const text = raw.replace(/[^\p{L}\p{M}\s'’.-]/gu, "").replaceAll("'", "’").replace(/\s+/g, " ").trim().slice(0, 22);
  if (/^(l’|(les?|la|une?|mon|ma|notre|the|our|my|an?) )/i.test(text)) return text.charAt(0).toLocaleLowerCase() + text.slice(1);
  return text.replace(/(^|[ -])\p{Ll}/gu, (c) => c.toLocaleUpperCase());
}
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const fill = (text: string) => capital(text.replaceAll("{name}", name));

/** Écrit le nom dans le titre, et redonne à la feuille de style la largeur des textes, d'où vient leur taille. */
function setTitle(s: Pick<Sentence, "name" | "away" | "here">) {
  const width = (key: "who" | "away" | "here", text: string) => {
    const el = document.querySelector<HTMLElement>(`[data-${key}]`)!;
    el.textContent = text;
    return el.getBoundingClientRect().width / parseFloat(getComputedStyle(el).fontSize);
  };
  const [n, a, h] = [width("who", s.name), width("away", s.away), width("here", s.here)];
  root.style.setProperty("--wn", n.toFixed(3));
  root.style.setProperty("--wa", a.toFixed(3));
  root.style.setProperty("--w1", (n + a + (data.gap ? 0.21 : 0)).toFixed(3));
  root.style.setProperty("--w2", h.toFixed(3));
}

const isYou = (raw: string) => hero.you.words.includes(tidy(raw).toLocaleLowerCase());

/** `typing` : le visiteur n'a pas fini. « Me » est peut-être le début de Mélanie : on attend pour dire « vous ». */
function write(raw: string, typing = false) {
  name = tidy(raw);
  you = !typing && isYou(raw);
  const s: Sentence = you
    ? hero.you
    : name
      ? { name: capital(name), away: hero.away, here: fill(hero.hereNamed), lead: hero.leadNamed.map(fill) }
      : hero;
  setTitle(s);
  const stop = data.gap ? "." : "。";
  $("title").textContent = `${s.name}${data.gap}${s.away}${stop}${data.gap}${s.here}${stop}`;
  all("#lead > span").forEach((e, i) => (e.textContent = s.lead[i]!));

  $("name").classList.toggle("blank", !name);
  const button = you ? contact.buttonYou : name ? fill(contact.buttonNamed) : contact.button;
  const message = encodeURIComponent(you ? contact.messageYou : name ? fill(contact.message) : contact.messageEmpty);
  $("button").textContent = button;
  all<HTMLAnchorElement>(".send").forEach((a) => (a.href = data.send + message));
  all<HTMLAnchorElement>(".mail").forEach((a) => (a.href = data.mailto + message));
  show();
}

/** La scène de l'arrivée, pour cette personne-là : elle est là, elle s'absente, son logiciel prend le relais. */
function replay() {
  const { classList } = $("lockup");
  classList.add("still");
  void $("lockup").offsetWidth;
  classList.remove("still");
}

/** Les ancres des anciens sites, encore dans des liens : ce ne sont pas des prénoms. */
const ANCHORS = /^#(benefits|solutions|demos|results|testimonials|process|faq|offer|contact|cta-final)$/;
/** Le prénom est aussi dans l'adresse (devmaster.ai/fr/#Sylvie) : elle s'envoie telle quelle à Sylvie, ou à son patron. */
function fromAddress() {
  try {
    who.value = ANCHORS.test(location.hash) ? "" : tidy(decodeURIComponent(location.hash.slice(1)));
  } catch {
    who.value = "";
  }
  write(who.value);
}
let pause = 0;
who.addEventListener("input", (e) => {
  // En chinois, le pinyin s'écrit d'abord en lettres : on le montre, on attend le prénom pour le reste.
  if (!data.gap && (e as InputEvent).isComposing) return setTitle({ ...hero, name: who.value || hero.name });
  write(who.value, true);
  replay();
  clearTimeout(pause);
  if (isYou(who.value)) pause = window.setTimeout(() => write(who.value), 700);
  history.replaceState(null, "", name ? `#${encodeURIComponent(name)}` : location.pathname + location.search);
});
who.addEventListener("compositionend", () => who.dispatchEvent(new Event("input")));
who.addEventListener("keydown", (e) => {
  // 229 : la touche valide un mot en cours de saisie (pinyin). `isComposing` serait vrai aussi pour « OK » sur Android.
  if (e.keyCode === 229 || (e.key !== "Enter" && e.key !== "Escape")) return;
  $("name").classList.add("done");
  if (isYou(who.value)) write(who.value);
  if (e.key === "Enter") document.querySelector<HTMLElement>(".act .send")!.focus();
  else who.blur();
});
who.addEventListener("pointerleave", () => $("name").classList.remove("done"));
addEventListener("hashchange", () => (fromAddress(), replay()));

/* ------------------------------------------------------------------ L'heure */

const day = $("day");
const HOUR = 36e5;
let shift = 0;
let length = 12;
let back = 0;

function show() {
  const time = new Date(Date.now() + shift * HOUR);
  let text: string;
  [text, length] = window.showHour(time, shift !== 0);
  // Quand c'est le visiteur qui sait tout : s'il n'est pas là, c'est qu'il se repose.
  if (you && !shift) $("status").textContent = text = hero.you.status;
  day.ariaValueNow = (time.getHours() + time.getMinutes() / 60).toFixed(1);
  day.ariaValueText = `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}, ${text}`;
}
/** Lâchée, la lumière revient à l'heure qu'il est. */
function release() {
  const from = shift;
  const start = performance.now();
  const step = (now: number) => {
    const t = calm ? 1 : Math.min(1, (now - start) / 600);
    shift = t < 1 ? from * Math.pow(1 - t, 4) : 0;
    show();
    if (t < 1) back = requestAnimationFrame(step);
  };
  cancelAnimationFrame(back);
  if (from) back = requestAnimationFrame(step);
}
day.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  cancelAnimationFrame(back);
  day.setPointerCapture(e.pointerId);
  let x = e.clientX;
  const move = (m: PointerEvent) => {
    // La lumière reste sous le doigt : elle traverse le mur en `length` heures (voir hour.js).
    const path = day.clientWidth * (day.clientWidth < 1.4 * day.clientHeight ? 0.29 : 0.59);
    shift -= ((m.clientX - x) / path) * length;
    x = m.clientX;
    show();
  };
  const end = () => {
    day.removeEventListener("pointermove", move);
    release();
  };
  day.addEventListener("pointermove", move);
  day.addEventListener("pointerup", end, { once: true });
  day.addEventListener("pointercancel", end, { once: true });
});
day.addEventListener("keydown", (e) => {
  const by = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5, PageUp: 3, PageDown: -3 }[e.key];
  if (by) {
    e.preventDefault();
    cancelAnimationFrame(back);
    shift += by;
    show();
  } else if (e.key === "Escape") release();
});
day.addEventListener("blur", release);

// Un prénom dans l'adresse, ou remis dans le champ par le navigateur après un retour en arrière.
if (location.hash) fromAddress();
else if (who.value) write(who.value);
else show();
setInterval(() => !shift && !document.hidden && show(), 30_000);
document.addEventListener("visibilitychange", () => !shift && !document.hidden && show());
new ResizeObserver(show).observe($("wall"));
// La police arrivée, les mots n'ont plus tout à fait la même largeur.
document.fonts.ready.then(() => name && write(who.value));

/* ------------------------------------------------------------------ Les vrais logiciels */

const proof = document.getElementById("proof") as HTMLDialogElement | null;
const answer = document.getElementById("answer");
if (proof && answer) {
  const figures = [...proof.querySelectorAll("figure")];
  const open = (i: number) => {
    figures.forEach((f, k) => (f.hidden = k !== i));
    // Sur téléphone, l'écran est plus grand que son cadre : on le montre là où se lit la réponse.
    const view = figures[i]!.querySelector("picture")!;
    const [x, y, zoom] = figures[i]!.dataset.focus!.split(" ").map(Number);
    if (zoom) view.style.setProperty("--zoom", String(zoom));
    view.scrollTo(x! * view.scrollWidth - view.clientWidth / 2, y! * view.scrollHeight - view.clientHeight / 2);
  };
  answer.addEventListener("click", () => {
    proof.showModal();
    open(Math.max(0, figures.findIndex((f) => f.dataset.slug === answer.dataset.slug)));
  });
  document.getElementById("another")?.addEventListener("click", () => open((figures.findIndex((f) => !f.hidden) + 1) % figures.length));
  $("close").addEventListener("click", () => proof.close());
}

export {};
