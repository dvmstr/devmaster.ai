/**
 * La lumière passe sur l'Excel. Au-dessus d'elle, le tableur ; en dessous, l'appli, où ses cases vont se poser une à une
 * (morph.ts). L'Excel n'est qu'un cache posé sur l'appli, dont le bord suit la lumière. Tout dépend d'une seule valeur, la hauteur
 * de ce bord : on peut donc tirer le nom du doigt, dans les deux sens, et le lâcher n'importe quand.
 *
 * Le même passage sert à la page entière, à l'arrivée (le nom porte la lumière), et à la fenêtre, d'une démo à l'autre.
 */
import type { Morph } from "./morph";

export interface Fold {
  /** Ce qui attend que la lumière soit passée, puis prend sa place. */
  el: HTMLElement;
  /** La hauteur que le bord doit franchir pour le libérer. */
  line: number;
  /** D'ici là, invisible, et décalé d'autant. */
  dy: number;
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Lancée d'un coup, elle ralentit en arrivant. */
const launch = (u: number) => 0.62 * u * u * (3 - 2 * u) + 0.38 * (1 - (1 - u) ** 2.2);
const settle = (u: number) => u * u * (3 - 2 * u);
const root = document.documentElement;

export interface Setting {
  /** L'Excel, dont le dessin est le premier enfant ; la lumière qui suit son bord ; le nom, s'il la porte. */
  paper: HTMLElement;
  light: HTMLElement;
  name?: HTMLElement;
  /** Sa hauteur, quand il recouvre tout, et le temps que met la lumière à la remonter. */
  full: number;
  time: number;
  folds?: Fold[];
  morph?: Morph;
  /** Au départ : l'appli, ou l'Excel. */
  open?: boolean;
  /** Marque la page pendant le passage. */
  mark?: string;
}

export class Pass {
  readonly full: number;
  /** Où est le bord : à 0, on ne voit que l'appli ; à `full`, que l'Excel. */
  at: number;
  /** Le doigt tient le nom. */
  private held = false;
  private hurried = false;
  private over = false;
  /** Où il va : en haut, ou tout en bas. Son chemin : où il est à cet instant, et si c'est fini. */
  private goal = 0;
  private way?: (now: number) => [at: number, over: boolean];
  private frame = 0;
  private then = 0;
  private folds: (Fold & { t: number; v: number })[];
  private done: (() => void)[] = [];
  private ends: (() => void)[] = [];

  constructor(private on: Setting) {
    this.full = on.full;
    this.at = on.open ? 0 : on.full;
    this.folds = (on.folds ?? []).map((f) => ({ ...f, t: on.open ? 1 : 0, v: 0 }));
    on.paper.style.height = `${on.full}px`;
    on.paper.hidden = on.light.hidden = false;
    if (on.mark) root.classList.add(on.mark);
    this.draw();
  }

  /** La lumière remonte et laisse l'appli derrière elle. */
  rise() {
    if (this.over) return Promise.resolve();
    if (this.hurried) return this.landed();
    const from = this.at;
    this.goal = 0;
    return this.run(this.on.time * (0.35 + 0.65 * (from / this.full)), (u) => from * (1 - launch(u)));
  }
  /** Elle redescend : l'Excel revient. */
  fall(ms = 300 + 700 * (1 - this.at / this.full)) {
    const from = this.at;
    this.goal = this.full;
    return this.run(ms, (u) => from + (this.full - from) * settle(u));
  }
  /** Le visiteur est pressé : on finit tout de suite, sans couper. */
  finish() {
    if (this.over || this.held || this.hurried) return;
    const [from, to] = [this.at, this.goal];
    this.hurried = !to;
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
    if (this.held || !name) return;
    const grip = e.clientY - this.at;
    let [y, time, speed] = [e.clientY, e.timeStamp, 0];
    this.held = true;
    this.way = undefined;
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
    if (this.way && !this.held) {
      const [at, over] = this.way(now);
      this.at = at;
      if (over) this.way = undefined;
    }
    let calm = !this.way && !this.held;
    for (const f of this.folds) {
      const goal = this.at < f.line ? 1 : 0;
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        f.v += (190 * (goal - f.t) - 20 * f.v) * h;
        f.t += f.v * h;
      }
      if (Math.abs(goal - f.t) < 0.002 && Math.abs(f.v) < 0.02) [f.t, f.v] = [goal, 0];
      else calm = false;
    }
    if (this.on.morph && !this.on.morph.step(this.at, dt)) calm = false;
    this.draw();
    if (!calm) this.frame = requestAnimationFrame(this.step);
    else if (this.at === 0) this.land();
    else this.arrive();
  };

  private draw() {
    const { paper, light, name, full, morph } = this.on;
    const y = Math.round(this.at * devicePixelRatio) / devicePixelRatio;
    // Un cache qui remonte, une image qui redescend d'autant : elle ne bouge pas, son bord si.
    paper.style.transform = `translate3d(0, ${y - full}px, 0)`;
    (paper.firstElementChild as HTMLElement).style.transform = `translate3d(0, ${full - y}px, 0)`;
    light.style.transform = `translate3d(0, ${y}px, 0)`;
    light.style.opacity = String(clamp(y / 110));
    if (name) name.style.transform = `translate3d(-50%, ${Math.max(0, y - name.offsetHeight / 2)}px, 0)`;
    for (const { el, dy, t } of this.folds) {
      el.style.translate = t === 1 ? "" : `0 ${dy * (1 - t)}px`;
      el.style.opacity = t === 1 ? "" : String(clamp(t));
      // Dès qu'on le voit, on peut le toucher.
      el.style.pointerEvents = t > 0.7 ? "auto" : "";
    }
    morph?.draw(this.at);
  }

  private arrive() {
    for (const done of this.done.splice(0)) done();
  }
  /** Fini : on ne voit plus que l'appli. */
  land() {
    if (this.over) return;
    this.held = false;
    cancelAnimationFrame(this.frame);
    [this.frame, this.at, this.way] = [0, 0, undefined];
    for (const f of this.folds) [f.t, f.v] = [1, 0];
    this.draw();
    this.over = true;
    this.on.morph?.end();
    this.on.paper.hidden = this.on.light.hidden = true;
    if (this.on.mark) root.classList.remove(this.on.mark);
    this.arrive();
    for (const end of this.ends.splice(0)) end();
  }
  /** Le bord n'est plus en haut, ou quelque chose bouge encore. */
  get busy() {
    return !this.over;
  }
}
