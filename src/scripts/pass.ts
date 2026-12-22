/**
 * Devmaster passe sur l'Excel. Au-dessus du nom, le tableur ; en dessous, le logiciel. L'Excel n'est qu'un cache posé sur
 * la page, dont le bord suit le nom : la page, dessous, est déjà la vraie. Chaque élément du logiciel attend replié à la
 * place de la case d'où il vient, et se déplie, en ressort, quand le bord la franchit. Tout dépend d'une seule valeur, la
 * hauteur du bord : on peut donc tirer le nom du doigt, dans les deux sens, et le lâcher n'importe quand.
 */
export interface Fold {
  el: HTMLElement;
  /** La hauteur que le bord doit franchir pour le libérer. */
  line: number;
  /** Replié, il est décalé d'autant… */
  dy: number;
  /** … aminci d'autant, en haut et en bas… */
  trim?: number;
  /** … et invisible. */
  fade?: boolean;
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Un tronçon de `a` à `b`, parti à la vitesse `v`, arrivé à la vitesse `w` : les tronçons s'enchaînent sans à-coup. */
const leg = (a: number, b: number, v: number, w: number, s: number) => a + (b - a) * s * s * (3 - 2 * s) + v * s * (1 - s) ** 2 - w * s * s * (1 - s);
const root = document.documentElement;

export interface Setting {
  /** L'Excel, dont le dessin est le premier enfant ; la lumière qui suit son bord ; le nom, qui le porte. */
  paper: HTMLElement;
  light: HTMLElement;
  name: HTMLElement;
  /** Sa hauteur, quand il recouvre tout. */
  full: number;
  /** La hauteur où le nom ralentit : l'avant et l'après, d'un seul regard. */
  mid: number;
  folds: Fold[];
  /** Ce qui arrive, une seule fois, quand le bord passe au-dessus d'une hauteur : une ligne de l'Excel s'envole. */
  cues?: [y: number, go: () => void][];
  /** Au départ : la page, ou l'Excel. */
  open: boolean;
}

export class Pass {
  readonly full: number;
  /** Où est le bord : à 0, on ne voit que la page ; à `full`, que l'Excel. */
  at: number;
  /** Le doigt tient le nom. */
  private held = false;
  private hurried = false;
  /** Son chemin : où il est à cet instant, et si c'est fini. */
  private way?: (now: number) => [at: number, over: boolean];
  private frame = 0;
  private then = 0;
  private folds: (Fold & { t: number; v: number; margin: number })[];
  private cues: [y: number, go: () => void][];
  private done: (() => void)[] = [];

  constructor(private on: Setting) {
    this.full = on.full;
    this.at = on.open ? 0 : on.full;
    this.cues = [...(on.cues ?? [])].sort((a, b) => a[0] - b[0]);
    this.folds = on.folds.map((f) => ({ ...f, t: on.open ? 1 : 0, v: 0, margin: f.trim === undefined ? 0 : parseFloat(getComputedStyle(f.el).marginTop) }));
    on.paper.style.height = `${on.full}px`;
    root.classList.add("passing");
    this.draw();
  }

  /** Le nom remonte et laisse le logiciel derrière lui. */
  rise() {
    if (this.hurried) return this.at ? this.landed() : Promise.resolve();
    const [from, slow, mid] = [this.at, 22, this.on.mid];
    const legs: [ms: number, to: number, speed: number][] = [[1000, mid + slow / 2, slow], [700, mid - slow / 2, slow], [1150, 0, 0]];
    if (from < mid + 80) legs.splice(0, 2);
    const total = legs.reduce((sum, [ms]) => sum + ms, 0);
    return this.run(total, (u) => {
      let [at, t, speed] = [from, u * total, 0];
      for (const [ms, to, next] of legs) {
        if (t <= ms) return leg(at, to, (-speed * ms) / 700, (-next * ms) / 700, t / ms);
        [at, t, speed] = [to, t - ms, next];
      }
      return 0;
    });
  }
  /** Il redescend : l'Excel revient. */
  fall() {
    const from = this.at;
    return this.run(300 + 800 * (1 - from / this.full), (u) => leg(from, this.full, 0, 0, u));
  }
  /** Le visiteur est pressé : on finit tout de suite, sans couper. */
  finish() {
    if (this.at === 0 || this.held || this.hurried) return;
    this.hurried = true;
    const from = this.at;
    void this.run(420, (u) => leg(from, 0, 0, 0, u));
  }
  private landed() {
    return new Promise<void>((done) => this.done.push(done));
  }
  private run(ms: number, path: (u: number) => number) {
    let start = 0;
    this.way = (now) => {
      start ||= now;
      const u = clamp((now - start) / ms);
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
    if (this.held) return;
    const { name } = this.on;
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
      if (this.at === 0 && !root.classList.contains("passing")) return;
      const from = this.at;
      // Arrêté avant d'être lâché : il n'a plus d'élan.
      if (u.timeStamp - time > 80) speed = 0;
      const pulled = y - e.clientY;
      if (from < 5 && Math.abs(pulled) < 5) return void (this.land(), far());
      if (pulled > 40 && from + speed * 0.12 > this.full * 0.62 && far()) return;
      const pull = 6.5;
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
    if (this.frame) return;
    this.then = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }
  private step = (now: number) => {
    this.frame = 0;
    const dt = Math.min(0.034, Math.max(0, now - this.then) / 1000);
    this.then = now;
    if (this.way && !this.held) {
      const [at, over] = this.way(now);
      this.at = at;
      if (over) this.way = undefined;
    }
    while (this.cues.length && this.at < this.cues.at(-1)![0]) this.cues.pop()![1]();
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
    this.draw();
    if (!calm) this.frame = requestAnimationFrame(this.step);
    else if (this.at === 0) this.land();
    else this.arrive();
  };

  private draw() {
    const { paper, light, name, full } = this.on;
    const y = Math.round(this.at * devicePixelRatio) / devicePixelRatio;
    // Un cache qui remonte, une image qui redescend d'autant : elle ne bouge pas, son bord si.
    paper.style.transform = `translate3d(0, ${y - full}px, 0)`;
    (paper.firstElementChild as HTMLElement).style.transform = `translate3d(0, ${full - y}px, 0)`;
    light.style.transform = `translate3d(0, ${y}px, 0)`;
    light.style.opacity = String(clamp(y / 110));
    const home = name.offsetHeight / 2;
    name.style.transform = `translate3d(-50%, ${Math.max(0, y - home)}px, 0)`;
    for (const { el, dy, trim, fade, t, margin } of this.folds) {
      el.style.translate = t === 1 ? "" : `0 ${dy * (1 - t)}px`;
      if (trim !== undefined) el.style.marginBlock = t === 1 ? "" : `${margin + trim * (1 - t)}px`;
      if (fade) el.style.opacity = t === 1 ? "" : String(clamp(t));
    }
  }

  private arrive() {
    for (const done of this.done.splice(0)) done();
  }
  /** Fini : on ne voit plus que la page. */
  land() {
    this.held = false;
    for (const [, go] of this.cues.splice(0).reverse()) go();
    cancelAnimationFrame(this.frame);
    [this.frame, this.at, this.way] = [0, 0, undefined];
    for (const f of this.folds) [f.t, f.v] = [1, 0];
    this.draw();
    root.classList.remove("passing");
    this.arrive();
  }
}
