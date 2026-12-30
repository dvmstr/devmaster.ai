/**
 * Le rideau : l'Excel, posé sur toute la page, de l'en-tête jusqu'aux métiers, qu'il ne recouvre jamais. La lumière suit son bord,
 * et le nom la porte. Au-dessus d'elle, le tableur ; en dessous, l'appli, où ses cases vont se poser une à une (morph.ts). Tout
 * dépend d'une seule valeur, la hauteur de ce bord. D'une démo à l'autre, il descend et remonte tout seul ; on peut aussi le faire
 * descendre en poussant de côté, ou tirer le nom du doigt, dans les deux sens : c'est toujours le même mouvement.
 */
import type { Morph } from "./morph";

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Lancée d'un coup, elle ralentit en arrivant. */
const launch = (u: number) => 0.62 * u * u * (3 - 2 * u) + 0.38 * (1 - (1 - u) ** 2.2);
const settle = (u: number) => u * u * (3 - 2 * u);
const root = document.documentElement;

export interface Setting {
  /** L'Excel, dont le dessin est dans le premier enfant ; la lumière qui suit son bord, et sa lueur ; le nom, qui la porte. */
  paper: HTMLElement;
  light: HTMLElement;
  name: HTMLElement;
  /** Sa hauteur, quand il est descendu ; et celle de la page. */
  full: number;
  room: number;
  /** Au départ, on voit l'appli ; sinon, l'Excel. */
  open: boolean;
  /** Il est remonté tout en haut : on ne le voit plus. */
  gone: () => void;
}
/** Sa raideur, quand il suit le doigt : il a un peu de retard, comme au bout d'un fil. */
const PULL = 15;

export class Pass {
  readonly full: number;
  /** Où est le bord : à 0, on ne voit que l'appli ; à `full`, que l'Excel. */
  at: number;
  private speed = 0;
  /** Ses cases, quand l'appli qu'elles deviennent est derrière lui. Sans elles, ce n'est qu'un rideau. */
  morph?: Morph;
  /** Le doigt tient le nom. */
  private held = false;
  /** On le pousse de côté : il va vers `goal`, qui change à chaque instant. */
  private led = false;
  /** La hauteur de la lueur, sous le bord. */
  private glow = 1;
  private quick = false;
  private over = false;
  /** Où il va : en haut, ou tout en bas. Son chemin : où il est à cet instant, et si c'est fini. */
  private goal = 0;
  private way?: (now: number) => [at: number, over: boolean];
  private frame = 0;
  private then = 0;
  private done: (() => void)[] = [];
  private ends: (() => void)[] = [];

  constructor(private on: Setting) {
    this.full = on.full;
    this.goal = this.at = on.open ? 0 : on.full;
    on.paper.style.height = `${on.full}px`;
    on.paper.hidden = on.light.hidden = false;
    root.classList.add("passing");
    this.glow = on.light.firstElementChild!.clientHeight || 1;
    this.draw();
  }

  /** La lumière remonte et laisse l'appli derrière elle ; `ms` : pour toute la hauteur. */
  rise(ms: number) {
    if (this.over) return Promise.resolve();
    const from = this.at;
    [this.goal, this.quick] = [0, false];
    return this.run(ms * (0.35 + 0.65 * (from / this.full)), (u) => from * (1 - launch(u)));
  }
  /** Elle redescend : l'Excel vient. */
  fall(ms = 300 + 700 * (1 - this.at / this.full)) {
    if (this.over || (this.at === this.full && !this.way && !this.led)) return Promise.resolve();
    // On l'a poussé : il finit sur sa lancée.
    if (this.led) return this.follow(1), this.landed();
    const from = this.at;
    [this.goal, this.quick] = [this.full, false];
    return this.run(ms, (u) => from + (this.full - from) * settle(u));
  }
  /** On le pousse : il descend d'autant ; `part` : de 0, replié, à 1, tout en bas. */
  follow(part: number) {
    if (this.over || this.held) return;
    [this.goal, this.led, this.way] = [part * this.full, true, undefined];
    this.wake();
  }
  /** Quelqu'un d'autre le prend en main : ce qu'on attendait de lui n'arrivera pas. */
  cut() {
    this.arrive();
  }
  /** Le visiteur est pressé : ce qui est en route finit tout de suite, sans couper. */
  finish() {
    if (!this.way || this.held || this.quick) return;
    const [from, to] = [this.at, this.goal];
    this.quick = true;
    void this.run(to ? 170 : 360, (u) => from + (to - from) * settle(u));
  }
  private landed() {
    return new Promise<void>((done) => this.done.push(done));
  }
  /** Quand tout sera posé, et la lumière éteinte. */
  rest() {
    return this.over ? Promise.resolve() : new Promise<void>((done) => this.ends.push(done));
  }
  private run(ms: number, path: (u: number) => number) {
    let start = 0;
    this.led = false;
    this.way = (now) => {
      start ||= now;
      const u = clamp((now - start) / Math.max(1, ms));
      return [path(u), u === 1];
    };
    this.wake();
    return this.landed();
  }

  /**
   * Le doigt prend le nom, le tire, le lâche ; il remonte alors tout seul, avec son élan. Tiré à fond, ou simplement
   * touché, il laisse `far` décider ; si elle ne fait rien, il remonte.
   */
  hold(e: PointerEvent, far: () => boolean) {
    const { name } = this.on;
    if (this.held) return;
    const grip = e.clientY - this.at;
    let [y, time, speed] = [e.clientY, e.timeStamp, 0];
    this.held = true;
    this.led = false;
    this.way = undefined;
    this.goal = 0;
    const drag = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      const dt = Math.max(1, m.timeStamp - time) / 1000;
      // Plafonnée : deux mouvements dans la même milliseconde donneraient une vitesse absurde.
      speed = Math.max(-2400, Math.min(900, (speed + (m.clientY - y) / dt) / 2));
      [y, time] = [m.clientY, m.timeStamp];
      this.at = Math.min(this.full, Math.max(0, y - grip));
      this.wake();
    };
    const drop = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      off.abort();
      this.held = false;
      if (this.over) return;
      const from = this.at;
      // Arrêté avant d'être lâché : il n'a plus d'élan.
      if (u.timeStamp - time > 80) speed = 0;
      const pulled = y - e.clientY;
      // Un doigt qui touche tremble un peu.
      if (from < 15 && Math.abs(pulled) < 15) {
        if (!far()) this.land();
        return;
      }
      if (pulled > 40 && from + speed * 0.12 > this.full * 0.62 && far()) return;
      const pull = 5;
      const push = speed + pull * from;
      let start = 0;
      this.way = (now) => {
        start ||= now;
        const t = (now - start) / 1000;
        const at = (from + push * t) * Math.exp(-pull * t);
        return at < 0.6 ? [0, true] : [Math.min(this.full, at), false];
      };
      this.wake();
    };
    const off = new AbortController();
    name.setPointerCapture(e.pointerId);
    name.addEventListener("pointermove", drag, { signal: off.signal });
    for (const end of ["pointerup", "pointercancel"] as const) name.addEventListener(end, drop, { signal: off.signal });
  }

  private wake() {
    if (this.frame || this.over) return;
    this.then = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }
  private step = (now: number) => {
    this.frame = 0;
    // Un appareil lent saute des images, il ne ralentit pas le temps.
    const dt = Math.min(0.15, Math.max(0, now - this.then) / 1000);
    this.then = now;
    const was = this.at;
    if (this.led) this.trail(dt);
    else {
      if (this.way && !this.held) {
        const [at, over] = this.way(now);
        this.at = at;
        if (over) this.way = undefined;
      }
      if (dt) this.speed = (this.at - was) / dt;
    }
    let calm = !this.led && !this.way && !this.held;
    if (this.morph && !this.morph.step(this.at, dt)) calm = false;
    this.draw();
    if (!calm) this.frame = requestAnimationFrame(this.step);
    else if (this.at === 0) this.land();
    else this.arrive();
  };

  /** Il rejoint `goal`, en partant de la vitesse qu'il a : un ressort amorti, qui ne dépasse jamais. */
  private trail(dt: number) {
    const gap = this.at - this.goal;
    const push = this.speed + PULL * gap;
    const fade = Math.exp(-PULL * dt);
    const left = (gap + push * dt) * fade;
    this.speed = push * fade - PULL * left;
    this.at = Math.min(this.full, Math.max(0, this.goal + left));
    if (Math.abs(left) < 0.4 && Math.abs(this.speed) < 10) [this.at, this.speed, this.led] = [this.goal, 0, false];
    // En bas, à rien près : on n'attend pas la fin de son amorti.
    else if (this.goal === this.full && this.full - this.at < 4) this.arrive();
  }

  private draw() {
    const { paper, light, name, full, room } = this.on;
    const y = Math.round(this.at * devicePixelRatio) / devicePixelRatio;
    // Un cache qui remonte, une image qui redescend d'autant : elle ne bouge pas, son bord si.
    paper.style.transform = `translate3d(0, ${y - full}px, 0)`;
    (paper.firstElementChild as HTMLElement).style.transform = `translate3d(0, ${full - y}px, 0)`;
    light.style.transform = `translate3d(0, ${y}px, 0)`;
    light.style.opacity = String(clamp(y / 110));
    // Près du bas, la lueur se tasse : elle s'éteint toujours avant la fin de la page, jamais coupée net.
    (light.firstElementChild as HTMLElement).style.transform = `scaleY(${clamp((room - y) / this.glow)})`;
    name.style.transform = `translate3d(-50%, ${Math.max(0, y - name.offsetHeight / 2)}px, 0)`;
    this.morph?.draw(this.at);
  }

  private arrive() {
    for (const done of this.done.splice(0)) done();
  }
  /** Fini : on ne voit plus que l'appli. */
  land() {
    if (this.over) return;
    this.held = this.led = false;
    cancelAnimationFrame(this.frame);
    [this.frame, this.at, this.way] = [0, 0, undefined];
    this.draw();
    this.over = true;
    this.morph?.end();
    const { paper, light, gone } = this.on;
    paper.hidden = light.hidden = true;
    root.classList.remove("passing");
    gone();
    this.arrive();
    for (const end of this.ends.splice(0)) end();
  }
  /** Le bord n'est plus en haut, ou quelque chose bouge encore. */
  get busy() {
    return !this.over;
  }
  /** On peut prendre le nom : derrière l'Excel, il y a ce qu'il devient, et il n'est pas en train de descendre. */
  get loose() {
    return !!this.morph && !((this.way || this.led) && this.goal);
  }
  /** Il vient, ou il est venu, pour une appli qui n'est pas encore derrière lui. */
  get coming() {
    return !this.over && !!this.goal && !this.morph;
  }
}
