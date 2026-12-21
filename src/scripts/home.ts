import { CHIP_AT, HOLD, SCENES, USES, money, type Scene } from "../lib/stage";
import { match } from "../lib/match";

/**
 * L'accueil : une phrase s'écrit, le logiciel s'ouvre, se recompose, travaille. Puis le visiteur écrit la sienne.
 * Les mouvements sont en CSS (styles/stage.css) ; ce script ne fait que changer d'état au bon moment.
 */
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const stage = $("[data-stage]");
const lean = $("[data-lean]");
const form = $<HTMLFormElement>("[data-dock]");
const input = $<HTMLTextAreaElement>("[data-say]");
const ghost = $("[data-ghost]");
const send = $<HTMLAnchorElement>("[data-send]");
const mail = $<HTMLAnchorElement>("[data-mail]");
const toggle = $<HTMLButtonElement>("[data-toggle]");
const dotbar = $("[data-dots]");
const dots = [...document.querySelectorAll<HTMLButtonElement>("[data-dot]")];
const plates = [...stage.querySelectorAll<HTMLElement>("[data-p]")];
const faces = [...stage.querySelectorAll<HTMLElement>("[data-f]")];
const minis = [...stage.querySelectorAll<HTMLElement>("[data-m]")];
const sentences: string[] = JSON.parse(form.dataset.sentences!);
const format = money(document.documentElement.lang.slice(0, 2));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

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

const flag = (name: string, on: boolean, value = "") => (on ? stage.setAttribute(name, value) : stage.removeAttribute(name));

/** Affiche la face d'un logiciel sur chaque plaque (null : plaques vierges). */
function show(scene: Scene | null) {
  for (const f of faces) f.classList.toggle("on", f.dataset.f === scene);
}
function layout(scene: Scene) {
  stage.dataset.scene = scene;
  for (const p of plates) if (!p.dataset.p!.startsWith("x")) p.toggleAttribute("data-off", !USES[scene].includes(p.dataset.p as never));
}

/** « 2180,3080@350,3980@950 » : part de 2180, monte à 3080 dès 350 ms, puis à 3980 dès 950 ms. */
const steps = (s: string) => s.split(",").map((part) => part.split("@").map(Number) as [number, number?]);
function rewind(scene: Scene) {
  if (calm) return;
  for (const el of stage.querySelectorAll<HTMLElement>(`[data-f="${scene}"] :is([data-count], [data-steps])`))
    el.textContent = el.dataset.count ? format(steps(el.dataset.count)[0]![0]) : String(steps(el.dataset.steps!)[0]![0]);
}
async function count(scene: Scene, id: number) {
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
  if (calm) return flag("data-chip", true);
  dotbar.toggleAttribute("data-live", true);
  void count(scene, id);
  await sleep(CHIP_AT[scene], id);
  flag("data-chip", true);
}

/** Ouvre le logiciel affiché, change ses plaques, le referme sur le suivant. */
async function compose(scene: Scene, id: number, extras: Scene[] = [], said = "") {
  for (const name of ["data-live", "data-chip", "data-extra", "data-said"]) flag(name, false);
  if (calm) {
    layout(scene);
    show(scene);
    stage.dataset.state = "closed";
    for (const name of ["data-live", "data-chip"]) flag(name, true);
  } else {
    const wasOpen = stage.dataset.state === "open";
    stage.dataset.state = "open";
    await sleep(wasOpen ? 60 : 420, id);
    show(null);
    await sleep(200, id);
    layout(scene);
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
  }
  if (extras.length) {
    for (const m of minis) m.classList.toggle("on", extras.indexOf(m.dataset.m as Scene) === (m.closest(".p-x1") ? 0 : 1));
    flag("data-extra", true, extras.map((_, i) => i + 1).join(" "));
    await sleep(40, id);
  }
  if (!calm) await work(scene, id);
}

async function write(text: string, id: number) {
  ghost.textContent = "";
  for (const c of text) {
    ghost.textContent += c;
    await sleep(c === " " ? 46 : 20 + Math.random() * 26, id);
  }
}

/** Plaques vierges et champ vide : la place du visiteur. */
async function invite(id: number) {
  for (const name of ["data-live", "data-chip", "data-extra", "data-said"]) flag(name, false);
  stage.dataset.state = calm ? "closed" : "open";
  await sleep(calm ? 0 : 260, id);
  show(null);
  await sleep(calm ? 0 : 200, id);
  layout("you");
}

function mark(i: number) {
  dotbar.removeAttribute("data-live");
  dots.forEach((d, k) => (k === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
}

async function play(from: number, arriving = false) {
  const id = ++run;
  form.dataset.mode = "demo";
  try {
    for (let i = from; ; i = (i + 1) % SCENES.length) {
      current = i;
      mark(i);
      if (arriving) {
        rewind(SCENES[i]!);
        if (!calm) await sleep(1250, id);
        await work(SCENES[i]!, id);
        arriving = false;
      } else {
        if (!calm) await write(sentences[i]!, id);
        else ghost.textContent = sentences[i]!;
        await sleep(calm ? 0 : 320, id);
        await compose(SCENES[i]!, id);
      }
      if (calm) return; // animations réduites : pas de défilement automatique, les points suffisent
      await sleep(HOLD - CHIP_AT[SCENES[i]!], id);
      // Deux fois par tour, la scène se vide et laisse la place.
      if (i === 2 || i === SCENES.length - 1) {
        ghost.textContent = "";
        form.dataset.mode = "invite";
        mark(-1);
        await invite(id);
        await sleep(4200, id);
        form.dataset.mode = "demo";
      }
    }
  } catch (e) {
    if (e !== STOP) throw e;
  }
}

// La phrase du visiteur ------------------------------------------------------------------------------------------
input.addEventListener("focus", () => {
  if (form.dataset.mode === "done") return;
  const id = ++run;
  form.dataset.mode = "edit";
  ghost.textContent = "";
  mark(-1);
  invite(id).catch(() => {});
});
input.addEventListener("input", () => {
  if (form.dataset.mode === "done") {
    form.dataset.mode = "edit";
    invite(++run).catch(() => {});
  }
});
input.addEventListener("blur", () => {
  if (form.dataset.mode === "edit" && !input.value.trim()) void play((current + 1) % SCENES.length);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  } else if (e.key === "Escape") {
    input.value = "";
    form.dataset.mode = "edit";
    input.blur();
  }
});
$("[data-turn]").addEventListener("click", () => input.focus());

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const said = input.value.trim().replace(/\s+/g, " ");
  if (!said) return input.focus();
  const id = ++run;
  form.dataset.mode = "done";
  input.blur();
  const message = form.dataset.message!.replace("{text}", said);
  send.href = `${form.action}?text=${encodeURIComponent(message)}`;
  mail.href = `mailto:${mail.dataset.mail}?subject=${encodeURIComponent(mail.dataset.subject!)}&body=${encodeURIComponent(message)}`;
  const [best, ...others] = match(said);
  compose(best ?? "you", id, others.slice(0, 2), best ? "" : said).catch(() => {});
});

// Commandes ------------------------------------------------------------------------------------------------------
dots.forEach((d, i) =>
  d.addEventListener("click", () => {
    input.value = "";
    void play(i);
  }),
);
toggle.addEventListener("click", () => {
  paused = !paused;
  flag("data-paused", paused);
  document.documentElement.toggleAttribute("data-paused", paused);
  toggle.setAttribute("aria-label", paused ? toggle.dataset.play! : toggle.dataset.pause!);
});

// L'objet suit le regard : ses plaques se décalent selon leur profondeur (souris seulement).
if (!calm && matchMedia("(hover: hover) and (pointer: fine)").matches) {
  const layers = stage.querySelectorAll<HTMLElement>(".plate");
  let tx = 0, ty = 0, x = 0, y = 0, moving = false;
  const follow = () => {
    x += (tx - x) * 0.075;
    y += (ty - y) * 0.075;
    lean.style.transform = `perspective(230em) rotateX(${(-y * 3).toFixed(3)}deg) rotateY(${(x * 5).toFixed(3)}deg)`;
    layers.forEach((p, i) => (p.style.translate = `${(x * i * 0.09).toFixed(3)}em ${(y * i * 0.07).toFixed(3)}em`));
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.002) requestAnimationFrame(follow);
    else moving = false;
  };
  addEventListener("pointermove", (e) => {
    tx = (e.clientX / innerWidth) * 2 - 1;
    ty = (e.clientY / innerHeight) * 2 - 1;
    if (!moving) {
      moving = true;
      requestAnimationFrame(follow);
    }
  }, { passive: true });
}

void play(0, true);
if (location.hash === "#say") input.focus();
