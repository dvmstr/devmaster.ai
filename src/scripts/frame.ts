/**
 * La fenêtre : une vraie démo, écran par écran. Ce sont les photos prises par le robot (vitrine/robot.mjs), avec des portes
 * là où son menu mène à un autre écran. Avant chaque démo, son Excel : il descend dans la fenêtre, et la lumière le remonte.
 */
import { draw, type Door, type Labels, type Shot } from "./excel";

export interface Screen {
  id: string;
  title: string;
  phone?: Shot;
  wide?: Shot;
}
export interface Demo {
  slug: string;
  trade: string;
  /** Ce que le film enchaîne tout seul ; le premier est celui que l'Excel devient. */
  path: Record<"phone" | "wide", string[]>;
  screens: Screen[];
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Assez de place pour le format ordinateur. */
export const roomy = matchMedia("(min-width: 900px) and (min-height: 520px)");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const box = (name: string) => Object.assign(document.createElement("div"), { className: name });

function photo(src: string, alt = "") {
  const picture = document.createElement("picture");
  const source = document.createElement("source");
  const image = new Image();
  Object.assign(source, { type: "image/avif", srcset: `/vitrine/img/${src}.avif` });
  picture.append(source, image);
  Object.assign(image, { alt, decoding: "async", draggable: false, src: `/vitrine/img/${src}.webp` });
  return picture;
}
/** Prêt à être montré d'un coup. Sans sa photo, un écran ne se montre pas : au bout de dix secondes, on ne l'attend plus. */
const ready = (el: HTMLElement) =>
  Promise.race([
    Promise.all([...el.querySelectorAll("img")].map((image, i) => image.decode().catch((e) => (i ? undefined : Promise.reject(e))))),
    wait(10_000).then(() => Promise.reject(new Error("la photo n'arrive pas"))),
  ]);

export class Frame {
  demo!: Demo;
  screen!: Screen;
  private view?: HTMLElement;
  private turn = 0;
  private sheet = box("sheet");
  private light = box("light");
  private canvas = document.createElement("canvas");
  /** On attend ailleurs : le passage en cours se presse. */
  private hurried = false;

  /** `touched` : le visiteur a pris la main. */
  constructor(
    readonly place: HTMLElement,
    private touched: () => void,
  ) {
    this.sheet.append(this.canvas);
    this.sheet.hidden = this.light.hidden = true;
    place.append(this.sheet, this.light);
    // La première photo est déjà dans la page.
    this.view = place.querySelector<HTMLElement>(".view") ?? undefined;
    // L'échelle de la photo : tout ce qui est posé dessus la suit.
    new ResizeObserver(() => (this.fit(), this.cut())).observe(place);
    roomy.addEventListener("change", () => this.demo && void this.open(this.demo, this.screen).catch(() => {}));
    // On touche là où rien ne s'ouvre : les portes se signalent ; s'il n'y en a aucune, on revient au premier écran.
    place.addEventListener("click", (e) => {
      if ((e.target as Element).closest("button")) return;
      if (!this.view?.querySelector("button")) return void this.go(this.hero().id);
      place.classList.remove("hint");
      void place.offsetWidth;
      place.classList.add("hint");
    });
  }

  path(demo = this.demo) {
    return demo.path[roomy.matches ? "wide" : "phone"];
  }
  hero(demo = this.demo) {
    return demo.screens.find((s) => s.id === this.path(demo)[0]) ?? demo.screens[0]!;
  }
  shot(screen = this.screen): Shot {
    return (roomy.matches ? (screen.wide ?? screen.phone) : (screen.phone ?? screen.wide))!;
  }
  get scale() {
    return this.place.clientWidth / this.shot().w;
  }
  private fit() {
    if (this.screen) this.place.style.setProperty("--k", String(this.scale));
  }

  private build(screen: Screen, demo = this.demo) {
    const shot = this.shot(screen);
    const view = box("view");
    const page = box("page");
    page.append(photo(shot.src, screen.title));
    page.style.aspectRatio = `${shot.w} / ${shot.h}`;
    const scroll = box("scroll");
    scroll.append(page);
    view.append(scroll);
    const px = (v: number) => `calc(var(--k) * ${v}px)`;
    let bar: HTMLElement | undefined;
    if (shot.bar) {
      const { x, y, w, h, r, src, at } = shot.bar;
      bar = box("dock");
      const glass = box("glass");
      Object.assign(glass.style, { left: px(x), bottom: px(y), width: px(w), height: px(h), borderRadius: px(r) });
      const image = photo(src);
      Object.assign(image.style, { left: px(at[0]), bottom: px(at[1]), width: px(at[2]) });
      bar.append(glass, image);
      view.append(bar);
    }
    // Les petites portes par-dessus les grandes : un bouton posé sur une ligne reste un bouton.
    for (const d of [...shot.spots].sort((a, b) => b.w * b.h - a.w * a.h)) {
      const door = Object.assign(document.createElement("button"), { type: "button", ariaLabel: d.text || demo.screens.find((s) => s.id === d.to)!.title });
      Object.assign(door.style, { left: px(d.x), width: px(d.w), height: px(d.h), ...(d.pinned ? { bottom: px(d.y) } : { top: px(d.y) }) });
      door.addEventListener("click", () => {
        this.touched();
        // La photo tarde : la porte montre qu'on l'a bien touchée.
        door.classList.add("wait");
        void this.go(d.to, d).finally(() => door.classList.remove("wait"));
      });
      (d.pinned && bar ? bar : page).append(door);
    }
    return view;
  }
  /** L'écran d'avant s'en va. Au clavier, on était peut-être dessus : on reste dans la fenêtre. */
  private drop(old?: HTMLElement) {
    const here = old?.contains(document.activeElement);
    old?.remove();
    if (here) this.place.focus({ preventScroll: true });
  }
  /** Pose un écran, sans rien animer. Si sa photo n'arrive pas, celui d'avant reste. */
  async open(demo: Demo, screen = this.hero(demo)) {
    const turn = ++this.turn;
    // La toute première : son Excel se dessine avant même que sa photo soit là.
    if (!this.screen) [this.demo, this.screen] = [demo, screen];
    const view = this.build(screen, demo);
    await ready(view);
    if (turn !== this.turn) return;
    [this.demo, this.screen] = [demo, screen];
    this.fit();
    this.drop(this.view);
    this.place.prepend(view);
    this.view = view;
    this.place.ariaLabel = `${demo.trade} : ${screen.title}`;
    // Les écrans suivants arrivent pendant qu'on regarde celui-ci.
    for (const s of demo.screens.filter((s) => s !== screen && this.path().includes(s.id))) photo(this.shot(s).src);
  }
  /** Va chercher son premier écran, sans rien montrer. */
  async fetch(demo: Demo) {
    await ready(this.build(this.hero(demo), demo));
    return demo;
  }
  /** Passe une porte : on change d'onglet, ou on entre dans ce qu'on a touché. */
  async go(id: string, door?: Door) {
    const next = this.demo.screens.find((s) => s.id === id);
    if (!next || next === this.screen) return;
    const turn = ++this.turn;
    const view = this.build(next);
    try {
      await ready(view);
    } catch {
      return;
    }
    if (turn !== this.turn) return;
    const old = this.view;
    const from = door?.deep && !calm.matches ? this.where(door) : undefined;
    this.screen = next;
    this.view = view;
    this.place.ariaLabel = `${this.demo.trade} : ${next.title}`;
    old?.after(view);
    if (!calm.matches) {
      const { clientWidth: W, clientHeight: H } = this.place;
      const show = from
        ? view.animate([{ clipPath: `inset(${from.y}px ${W - from.x - from.w}px ${H - from.y - from.h}px ${from.x}px round 14px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 480, easing: "cubic-bezier(0.3, 0.9, 0.2, 1)" })
        : view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      await show.finished.catch(() => {});
    }
    this.drop(old);
  }
  /** Où est une porte, dans la fenêtre. */
  private where(d: Door) {
    const k = this.scale;
    const y = d.pinned ? this.place.clientHeight - (d.y + d.h) * k : d.y * k - (this.view?.firstElementChild?.scrollTop ?? 0);
    return { x: d.x * k, y, w: d.w * k, h: d.h * k };
  }
  /** La porte vers un écran, et où elle est ; on fait défiler s'il le faut. */
  async door(id: string) {
    const door = this.shot().spots.find((d) => d.to === id);
    if (!door) return;
    let at = this.where(door);
    const over = at.y + at.h + 70 - this.place.clientHeight;
    if (!door.pinned && over > 0) {
      this.view?.firstElementChild?.scrollBy({ top: over, behavior: "smooth" });
      await wait(550);
      at = this.where(door);
    }
    return { door, x: at.x + at.w / 2, y: at.y + at.h / 2 };
  }

  /** Remonte en haut de l'écran qu'on a fait défiler. */
  top() {
    this.view?.firstElementChild?.scrollTo(0, 0);
  }
  hurry() {
    this.hurried = true;
    for (const el of [this.sheet, this.canvas, this.light]) el.getAnimations().forEach((a) => a.updatePlaybackRate(6));
  }
  /** La fenêtre change de taille pendant que l'Excel la traverse : il n'y est plus à sa place, on s'en passe. */
  private cut() {
    if (this.sheet.hidden) return;
    this.sheet.hidden = this.light.hidden = true;
    this.hurry();
  }
  /** La démo suivante : son Excel descend dans la fenêtre, puis la lumière remonte et le change en appli. */
  async change(demo: Demo, labels: Labels) {
    this.hurried = false;
    if (calm.matches) return this.open(demo);
    const { clientWidth: W, clientHeight: H } = this.place;
    const shot = this.shot(this.hero(demo));
    draw(this.canvas, shot, { W, H, x: 0, y: 0, scale: W / shot.w, end: H, band: 32, formula: 0, letters: 21, left: W < 700 ? 25 : 32, tabs: 26 }, labels);
    this.sheet.hidden = this.light.hidden = false;
    const slide = async (from: number, to: number, duration: number, easing: string) => {
      const options: KeyframeAnimationOptions = { duration, easing, fill: "both" };
      const all = [
        this.sheet.animate([{ transform: `translateY(${from - H}px)` }, { transform: `translateY(${to - H}px)` }], options),
        this.canvas.animate([{ transform: `translateY(${H - from}px)` }, { transform: `translateY(${H - to}px)` }], options),
        this.light.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], options),
      ];
      if (this.hurried) this.hurry();
      await Promise.all(all.map((a) => a.finished)).catch(() => {});
    };
    /** Le temps de lire l'Excel, sauf si l'on est pressé. */
    const look = async () => {
      for (let left = 850; left > 0 && !this.hurried; left -= 50) await wait(50);
    };
    await slide(0, H, 620, "cubic-bezier(0.5, 0, 0.3, 1)");
    try {
      await Promise.all([this.open(demo), look()]);
    } finally {
      // Même si elle n'arrive pas : l'Excel remonte sur la démo d'avant.
      await slide(H, 0, 1500, "cubic-bezier(0.5, 0, 0.25, 1)");
      this.sheet.hidden = this.light.hidden = true;
      for (const el of [this.sheet, this.canvas, this.light]) el.getAnimations().forEach((a) => a.cancel());
    }
  }
}
