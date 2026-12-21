import { CHIP_AT, GLOWS, HOLD, SCENES, USES, money, type Scene } from "../lib/stage";
import { match, nearest, question, wantsWork, type Answer } from "../lib/match";
import type { World } from "./glass/world";

/**
 * L'écran unique. Une phrase s'écrit, le bloc de verre se découpe en logiciel, puis le visiteur prend la main : il écrit
 * son besoin (un logiciel se compose), pose une question (la réponse s'affiche) ou parcourt les réalisations. Ce script
 * change d'état au bon moment ; le mouvement est dans scripts/glass (verre) ou, à défaut, dans styles/stage.css.
 */
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const home = $("[data-home]");
const stage = $("[data-stage]");
const halo = $("[data-halo]");
const form = $<HTMLFormElement>("[data-dock]");
const input = $<HTMLTextAreaElement>("[data-say]");
const ghost = $("[data-ghost]");
const send = $<HTMLAnchorElement>("[data-send]");
const mail = $<HTMLAnchorElement>("[data-mail]");
const toggle = $<HTMLButtonElement>("[data-toggle]");
const dotbar = $("[data-dots]");
const dots = $$<HTMLButtonElement>("[data-dot]");
const asks = $$<HTMLButtonElement>("[data-ask-key]");
const rail = $("[data-rail]");
const cfg = JSON.parse(home.dataset.config!) as {
  sentences: string[]; answers: Record<Answer, [string, string]>; message: string; placeholder: string; another: string; find: string;
  question: string; home: string; work: string; titles: { home: string; work: string }; works: { slug: string; name: string; what: string; text: string }[];
};
const plates = [...stage.querySelectorAll<HTMLElement>("[data-p]")];
const faces = [...stage.querySelectorAll<HTMLElement>("[data-f]")];
const minis = [...stage.querySelectorAll<HTMLElement>("[data-m]")];
const format = money(document.documentElement.lang.slice(0, 2));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let world: World | null = null;

// Le temps de la scène : il s'arrête en pause ou quand l'onglet est caché, et tout s'annule quand le visiteur prend la main.
const STOP = Symbol("stop");
let run = 0;
let paused = false;
let current = 0;
const sleep = (ms: number, id: number) =>
  new Promise<void>((done, stop) => {
    let left = ms;
    let last = performance.now();
    const tick = () => {
      if (id !== run) return stop(STOP);
      const now = performance.now();
      if (!paused && !document.hidden) left -= Math.min(now - last, 120);
      last = now;
      if (left <= 1) done();
      else setTimeout(tick, Math.min(left, 60));
    };
    setTimeout(tick, Math.min(left, 60));
  });
/** Lance une suite d'étapes ; elle s'arrête sans bruit dès qu'une autre commence. */
const begin = (steps: (id: number) => Promise<void>) => {
  resting = false;
  steps(++run).catch((e) => {
    if (e !== STOP) throw e;
  });
};

const flag = (name: string, on: boolean, value = "") => (on ? stage.setAttribute(name, value) : stage.removeAttribute(name));
const mode = (m: "demo" | "invite" | "edit" | "done" | "answer") => (form.dataset.mode = m);

/** Affiche la face d'un logiciel sur chaque plaque (null : plaques vierges). */
function show(scene: Scene | null) {
  for (const f of faces) f.classList.toggle("on", f.dataset.f === scene);
  flag("data-faces", !!scene);
  world?.faces();
}
function layout(scene: Scene) {
  stage.dataset.scene = scene;
  for (const p of plates) if (!p.dataset.p!.startsWith("x")) p.toggleAttribute("data-off", !USES[scene].includes(p.dataset.p as never));
}
function light(scene: Scene | "block") {
  const [a, b] = GLOWS[scene];
  for (const el of [halo, stage.querySelector<HTMLElement>(".cast.p-base")!]) {
    el.style.setProperty("--glow", a);
    el.style.setProperty("--glow2", b);
  }
}

/** « 2180,3080@350,3980@950 » : part de 2180, monte à 3080 dès 350 ms, puis à 3980 dès 950 ms. */
const steps = (s: string) => s.split(",").map((part) => part.split("@").map(Number) as [number, number?]);
function rewind(scene: Scene) {
  if (calm) return;
  for (const el of stage.querySelectorAll<HTMLElement>(`[data-f="${scene}"] :is([data-count], [data-steps])`))
    el.textContent = el.dataset.count ? format(steps(el.dataset.count)[0]![0]) : String(steps(el.dataset.steps!)[0]![0]);
}
function count(scene: Scene, id: number) {
  const all = [...stage.querySelectorAll<HTMLElement>(`[data-f="${scene}"] :is([data-count], [data-steps])`)];
  if (!all.length || calm) return;
  let elapsed = 0;
  let last = performance.now();
  const frame = (now: number) => {
    if (id !== run) return;
    if (!paused) elapsed += Math.min(now - last, 120);
    last = now;
    let over = true;
    for (const el of all) {
      const [first, ...rest] = steps((el.dataset.count ?? el.dataset.steps)!);
      let value = first![0];
      for (const [to, at = 0] of rest) {
        const k = el.dataset.count ? Math.min(1, Math.max(0, (elapsed - at) / 650)) : Number(elapsed >= at + 200);
        value += (to - value) * (1 - (1 - k) ** 4);
        if (k < 1) over = false;
      }
      el.textContent = el.dataset.count ? format(Math.round(value)) : String(value);
    }
    if (!over) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Le logiciel est assemblé : il se met au travail. */
async function work(scene: Scene, id: number) {
  flag("data-live", true);
  dotbar.toggleAttribute("data-live", true);
  if (calm) return flag("data-chip", true);
  count(scene, id);
  await sleep(CHIP_AT[scene], id);
  flag("data-chip", true);
}
const quiet = () => {
  for (const name of ["data-live", "data-chip", "data-extra", "data-said"]) flag(name, false);
};

/** Ouvre ce qui est affiché, change les plaques, les referme sur le logiciel demandé. */
async function compose(scene: Scene, id: number, extras: Scene[] = [], said = "") {
  quiet();
  if (calm) {
    layout(scene);
    show(scene);
    stage.dataset.state = "closed";
    light(scene);
    for (const name of ["data-live", "data-chip"]) flag(name, true);
  } else if (world) {
    const block = stage.dataset.state === "block";
    if (!block) {
      show(null);
      stage.dataset.state = "open";
      world.go("open", scene);
      light(scene);
      await sleep(330, id);
    }
    layout(scene);
    stage.dataset.state = "open";
    world.go("open", scene);
    light(scene);
    await sleep(block ? 900 : 620, id);
    rewind(scene);
    show(scene);
    await sleep(700, id);
    stage.dataset.state = "closed";
    world.go("app", scene);
    await sleep(760, id);
  } else {
    const wasOpen = stage.dataset.state === "open";
    stage.dataset.state = "open";
    await sleep(wasOpen ? 60 : 420, id);
    show(null);
    await sleep(200, id);
    layout(scene);
    light(scene);
    await sleep(520, id);
    rewind(scene);
    show(scene);
    await sleep(900, id);
    stage.dataset.state = "closed";
    await sleep(980, id);
  }
  if (said) {
    $("[data-said]").textContent = said;
    flag("data-said", true);
    world?.faces();
  }
  if (extras.length) {
    for (const m of minis) m.classList.toggle("on", extras.indexOf(m.dataset.m as Scene) === (m.closest(".p-x1") ? 0 : 1));
    flag("data-extra", true, extras.map((_, i) => i + 1).join(" "));
    if (!calm) await sleep(40, id);
  }
  if (!calm) await work(scene, id);
}

async function write(text: string, id: number) {
  ghost.textContent = "";
  for (const c of text) {
    ghost.textContent += c;
    if (c !== " ") world?.key(0.34);
    await sleep(c === " " ? 46 : 20 + Math.random() * 26, id);
  }
}

/** Plus de logiciel : le bloc de verre vierge (ou, sans verre, des plaques vierges). C'est la place du visiteur. */
async function blank(id: number) {
  quiet();
  if (world) {
    show(null);
    stage.dataset.state = "block";
    world.go("block", "block");
    light("block");
    return;
  }
  stage.dataset.state = calm ? "closed" : "open";
  await sleep(calm ? 0 : 260, id);
  show(null);
  await sleep(calm ? 0 : 200, id);
  layout("you");
  light("you");
}

function mark(i: number) {
  dotbar.removeAttribute("data-live");
  dots.forEach((d, k) => (k === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
}

/** Personne depuis deux tours : on s'arrête sur un logiciel posé, sans plus rien calculer, jusqu'au prochain geste. */
let laps = 0;
let resting = false;
for (const type of ["pointermove", "pointerdown", "keydown"] as const)
  addEventListener(type, () => {
    laps = 0;
    if (resting && at() === "home") play((current + 1) % SCENES.length);
  }, { passive: true });

function play(from: number, how: "arrive" | "next" = "next") {
  resting = false;
  mode("demo");
  begin(async (id) => {
    if (how === "arrive" && world) {
      ghost.textContent = cfg.question;
      mode("invite");
      mark(-1);
      await blank(id);
      await sleep(3600, id);
      mode("demo");
    }
    for (let i = from, first = how === "arrive" && !world; ; i = (i + 1) % SCENES.length, first = false) {
      current = i;
      mark(i);
      if (first) {
        rewind(SCENES[i]!);
        flag("data-faces", true);
        if (!calm) await sleep(1250, id);
        await work(SCENES[i]!, id);
      } else {
        if (calm) ghost.textContent = cfg.sentences[i]!;
        else await write(cfg.sentences[i]!, id);
        await sleep(calm ? 0 : 260, id);
        await compose(SCENES[i]!, id);
      }
      if (calm) return; // animations réduites : pas de défilement automatique, les points suffisent
      await sleep(HOLD - CHIP_AT[SCENES[i]!], id);
      if (i === SCENES.length - 1 && ++laps >= 2) return void (resting = true);
      // Deux fois par tour, le verre redevient vierge et laisse la place.
      if (i === 2 || i === SCENES.length - 1) {
        ghost.textContent = cfg.question;
        mode("invite");
        mark(-1);
        await blank(id);
        await sleep(5200, id);
        mode("demo");
      }
    }
  });
}

// La barre ---------------------------------------------------------------------------------------------------------
const at = () => home.dataset.view as "home" | "work";
function press(key: string | null) {
  for (const b of asks) b.setAttribute("aria-pressed", String(b.dataset.askKey === key));
}
input.addEventListener("focus", () => {
  if (at() === "work" || form.dataset.mode === "done" || form.dataset.mode === "answer") return;
  mode("edit");
  ghost.textContent = "";
  mark(-1);
  begin(blank);
});
let searching = 0;
input.addEventListener("input", () => {
  if (at() === "work") {
    clearTimeout(searching);
    searching = window.setTimeout(() => {
      const q = input.value.trim();
      const hit = q.length > 1 ? cfg.works.find((w) => bare(`${w.name} ${w.what}`).includes(bare(q)))?.slug ?? find(q) : null;
      if (hit) center(hit);
    }, 140);
    return;
  }
  if (form.dataset.mode === "done" || form.dataset.mode === "answer") {
    mode("edit");
    press(null);
    begin(blank);
  }
  world?.key(1);
  world?.charge(Math.min(0.42, input.value.length * 0.011));
});
const bare = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const find = (q: string) => cfg.works.find((w) => bare(w.text).includes(bare(q)))?.slug ?? nearest(q, cfg.works);

input.addEventListener("blur", () => {
  if (at() === "home" && form.dataset.mode === "edit" && !input.value.trim()) play((current + 1) % SCENES.length);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  } else if (e.key === "Escape") {
    input.value = "";
    if (at() === "home") mode("edit");
    input.blur();
  }
});
$("[data-turn]").addEventListener("click", () => input.focus());

/** Répond à une question sur la feuille blanche, puis laisse la barre prête pour la suite. */
function answer(key: Answer) {
  const [ask, text] = cfg.answers[key];
  $("[data-ask]").textContent = ask;
  $("[data-reply]").textContent = text;
  input.value = "";
  input.placeholder = cfg.another;
  mode("answer");
  press(key);
  mark(-1);
  world?.charge(0);
  begin(async (id) => {
    await compose("answer", id);
    if (calm) return;
    await sleep(16_000, id);
    if (document.activeElement === input) return;
    input.placeholder = cfg.placeholder;
    press(null);
    play((current + 1) % SCENES.length);
  });
}
for (const b of asks) b.addEventListener("click", () => answer(b.dataset.askKey as Answer));

function build(said: string) {
  mode("done");
  mark(-1);
  world?.charge(0);
  const message = cfg.message.replace("{text}", said);
  send.href = `${form.action}?text=${encodeURIComponent(message)}`;
  mail.href = `mailto:${mail.dataset.mail}?subject=${encodeURIComponent(mail.dataset.subject!)}&body=${encodeURIComponent(message)}`;
  const close = cfg.works.find((w) => w.slug === nearest(said, cfg.works));
  $("[data-near]").hidden = !close;
  $("[data-plain]").hidden = !!close;
  if (close) {
    const link = $<HTMLAnchorElement>("[data-near-link]");
    link.textContent = `${close.name}, ${close.what}`;
    link.href = `${cfg.work}${close.slug}/`;
  }
  const [best, ...others] = match(said);
  begin((id) => compose(best ?? "you", id, others.slice(0, 2), best ? "" : said));
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const said = input.value.trim().replace(/\s+/g, " ");
  if (!said) return input.focus();
  if (at() === "work") {
    const hit = find(said);
    if (hit) return center(hit), input.blur();
    view("home", "", { quiet: true });
    input.value = said;
  } else if (wantsWork(said)) {
    input.value = "";
    input.blur();
    return view("work", "");
  }
  const key = question(said);
  input.blur();
  if (key) answer(key);
  else build(said);
});

// Les réalisations -------------------------------------------------------------------------------------------------
const cards = $$("[data-rail] > li");
const captions = $$(".captions > article");
const arrows = $$<HTMLButtonElement>("[data-step]");
let on = Math.max(0, cards.findIndex((c) => c.hasAttribute("data-on")));

function center(slug: string, smooth = true) {
  const card = cards.find((c) => c.dataset.slug === slug);
  if (!card) return;
  rail.scrollTo({ left: card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2, behavior: smooth && !calm ? "smooth" : "instant" });
}
const step = (by: number) => center(cards[Math.min(cards.length - 1, Math.max(0, on + by))]!.dataset.slug!);
function select(i: number, address = true) {
  on = i;
  const slug = cards[i]!.dataset.slug!;
  cards.forEach((c, k) => c.toggleAttribute("data-on", k === i));
  captions.forEach((c) => c.toggleAttribute("data-on", c.dataset.for === slug));
  arrows.forEach((a) => (a.disabled = a.dataset.step === "-1" ? i === 0 : i === cards.length - 1));
  if (address) locate("work", slug, false);
}
/** La carte au centre du rail, à chaque défilement (molette, doigt, flèches, recherche). */
let reading = 0;
rail.addEventListener("scroll", () => {
  reading ||= requestAnimationFrame(() => {
    reading = 0;
    if (at() !== "work" || cards.length < 2) return;
    const pace = cards[1]!.offsetLeft - cards[0]!.offsetLeft;
    const i = Math.min(cards.length - 1, Math.max(0, Math.round(rail.scrollLeft / pace)));
    if (i !== on) select(i);
  });
}, { passive: true });

/** L'adresse, le titre de l'onglet et les liens de langue suivent ce qui est à l'écran. */
function locate(to: "home" | "work", slug: string, push: boolean) {
  const path = to === "home" ? cfg.home : cfg.work + (slug ? `${slug}/` : "");
  const w = cfg.works.find((x) => x.slug === slug);
  document.title = to === "home" ? cfg.titles.home : w ? `${w.name} : ${w.what} | Devmaster` : cfg.titles.work;
  if (location.pathname !== path) history[push ? "pushState" : "replaceState"](null, "", path);
  const rest = to === "home" ? "" : `demos/${slug ? `${slug}/` : ""}`;
  for (const a of $$<HTMLAnchorElement>("[data-lang]")) a.href = a.dataset.lang! + rest;
  for (const a of $$("[data-open]")) a.toggleAttribute("aria-current", a.dataset.open === to && to === "work");
}

function view(to: "home" | "work", slug: string, { push = true, quiet: still = false, smooth = false } = {}) {
  const same = at() === to;
  home.dataset.view = to;
  input.value = "";
  press(null);
  locate(to, slug, push && !same);
  if (to === "work") {
    run++;
    quiet();
    show(null);
    input.placeholder = cfg.find;
    mode("edit");
    world?.go("gone", "block");
    center(slug || cfg.works[0]?.slug || "", smooth);
    select(Math.max(0, cards.findIndex((c) => c.dataset.slug === (slug || cfg.works[0]?.slug || ""))), !!slug);
  } else {
    input.placeholder = cfg.placeholder;
    if (world) stage.dataset.state = "block";
    if (!still) play(current, "arrive");
  }
}
for (const c of cards) {
  c.addEventListener("click", (e) => {
    const i = cards.indexOf(c);
    if (i !== on || c.dataset.slug) e.preventDefault();
    if (i !== on) center(c.dataset.slug!);
  });
}
for (const a of arrows) a.addEventListener("click", () => step(Number(a.dataset.step)));
let wheel = 0;
rail.addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // pavé tactile : défilement naturel
  e.preventDefault();
  if (e.timeStamp - wheel < 420 || Math.abs(e.deltaY) < 8) return;
  wheel = e.timeStamp;
  step(Math.sign(e.deltaY));
}, { passive: false });
addEventListener("keydown", (e) => {
  if (at() !== "work" || (e.target === input && input.value)) return;
  if (e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "Escape") view("home", "");
});

// La souris ou le doigt approche du lien : le premier visuel part tout de suite.
for (const a of $$('[data-open="work"]'))
  a.addEventListener("pointerover", () => {
    const img = cards[on]?.querySelector("img");
    if (img) img.loading = "eager";
  }, { once: true });

// Navigation sans rechargement : les liens restent de vrais liens (nouvel onglet, partage, moteurs de recherche).
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>("a[data-open], a[data-begin], a[data-near-link]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  document.querySelector<HTMLElement>("[popover]:popover-open")?.hidePopover();
  if (a.hasAttribute("data-near-link")) return view("work", a.pathname.slice(cfg.work.length).replace(/\/$/, ""));
  if (a.dataset.open === "work") return at() === "work" ? center(cfg.works[0]?.slug ?? "") : view("work", "");
  const say = a.hasAttribute("data-begin");
  if (at() !== "home" || !say) view("home", "", { quiet: say });
  if (say) input.focus();
});
addEventListener("popstate", () => {
  const inside = location.pathname.startsWith(cfg.work);
  view(inside ? "work" : "home", inside ? location.pathname.slice(cfg.work.length).replace(/\/$/, "") : "", { push: false });
});

// Commandes --------------------------------------------------------------------------------------------------------
dots.forEach((d, i) =>
  d.addEventListener("click", () => {
    input.value = "";
    press(null);
    play(i);
  }),
);
toggle.addEventListener("click", () => {
  paused = !paused;
  flag("data-paused", paused);
  document.documentElement.toggleAttribute("data-paused", paused);
  toggle.setAttribute("aria-label", paused ? toggle.dataset.play! : toggle.dataset.pause!);
  world?.wake();
});

// L'objet se prend en main : la souris l'oriente, on peut le saisir et le faire tourner.
const grab = $("[data-grab]");
let held = -1, px = 0, py = 0;
const look = (e: PointerEvent) => world?.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
addEventListener("pointermove", (e) => {
  if (e.pointerId === held) {
    world?.drag(e.clientX - px, e.clientY - py);
    [px, py] = [e.clientX, e.clientY];
  }
  if (e.pointerType === "mouse" || e.pointerId === held) look(e);
}, { passive: true });
grab.addEventListener("pointerdown", (e) => {
  if (e.button || !world) return;
  [held, px, py] = [e.pointerId, e.clientX, e.clientY];
  grab.setPointerCapture(held);
});
for (const type of ["pointerup", "pointercancel"] as const)
  addEventListener(type, (e) => {
    if (e.pointerId !== held) return;
    held = -1;
    world?.release();
    if (e.pointerType !== "mouse") world?.look(0, 0);
  });

// Départ -----------------------------------------------------------------------------------------------------------
async function start() {
  if (!calm) {
    // Le verre est chargé à part : le titre et la barre n'attendent pas.
    world = await import("./glass/world").then((m) => m.createWorld(stage, $("[data-title]"), $<HTMLCanvasElement>("[data-glass]"))).catch(() => null);
    if (world) {
      if (location.hash === "#lab") Object.assign(window, { world }); // captures (scripts/og)
      flag("data-gl", true);
      flag("data-faces", false);
      world.onBroken(() => {
        world?.stop();
        world = null;
        flag("data-gl", false);
        $("[data-glass]").remove();
        if (at() === "home") play(current);
      });
    }
  }
  if (!world) $("[data-title]").removeAttribute("data-big");
  void stage.offsetWidth;
  home.toggleAttribute("data-ready", true);
  if (at() === "work") {
    const slug = location.pathname.startsWith(cfg.work) ? location.pathname.slice(cfg.work.length).replace(/\/$/, "") : "";
    view("work", slug, { push: false });
    return;
  }
  // Le visiteur a pu agir avant que le verre soit prêt : on reprend là où il en est, jamais par-dessus lui.
  const asked = asks.find((b) => b.getAttribute("aria-pressed") === "true");
  const said = input.value.trim();
  if (asked) answer(asked.dataset.askKey as Answer);
  else if (form.dataset.mode === "done" && said) build(said);
  else if (document.activeElement === input || said) {
    mode("edit");
    ghost.textContent = "";
    mark(-1);
    begin(blank);
  } else {
    play(0, "arrive");
    if (location.hash === "#say") input.focus();
  }
}
void start();
