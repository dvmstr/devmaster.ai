/**
 * La rangée des métiers est un anneau : ni début, ni fin. Après le dernier vient le premier, et il y en a toujours de chaque côté.
 * Tout tient dans une valeur, `x` : où l'on en est, le long de l'anneau déroulé, sans limite dans les deux sens. Le doigt la pousse,
 * son élan la porte, et elle se pose toujours sur un métier. On peut aussi la pousser depuis la fenêtre, ou depuis l'Excel : une
 * largeur, un métier.
 */
const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Ring {
  /** Le visiteur s'en saisit ; on sait où elle va s'arrêter ; elle y est. */
  grabbed: () => void = () => {};
  heading: (i: number) => void = () => {};
  settled: (i: number) => void = () => {};
  /** Un doigt est posé dessus, bouge-t-il ou non ; et la dernière fois qu'on y a touché. */
  held = false;
  touched = -Infinity;
  /** On la pousse depuis la fenêtre, ou l'Excel. */
  private direct = false;
  /** Entre le moment où le visiteur s'en saisit et celui où elle s'arrête. */
  private free = false;
  private x = 0;
  private speed = 0;
  /** Le milieu de chaque métier sur l'anneau déroulé, et la longueur d'un tour. */
  private mids: number[] = [0];
  private lap = 1;
  private half = 0;
  /** Où elle va : son écart avec l'arrivée se referme comme un ressort amorti, en partant de la vitesse du doigt. */
  private way?: { to: number; x: number; gap: number; push: number; pull: number; start: number };
  private frame = 0;
  private pause = 0;
  private slid = false;
  /** Ce geste a déjà tourné la page : la fin de son élan ne compte plus. */
  private spent = false;

  constructor(
    private row: HTMLElement,
    private names: HTMLElement[],
  ) {
    row.classList.add("ring");
    this.measure();
    new ResizeObserver(() => this.measure()).observe(row);
    void document.fonts?.ready.then(() => this.measure());
    row.addEventListener("pointerdown", (e) => this.press(e));
    // Au bout d'un glissé, le doigt se lève sur un métier : ce n'est pas un choix.
    row.addEventListener("click", (e) => this.slid && e.detail && (e.preventDefault(), e.stopImmediatePropagation()), true);
    row.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    // Au clavier, le métier qu'on atteint vient se montrer.
    row.addEventListener("focusin", (e) => {
      const i = names.indexOf(e.target as HTMLElement);
      if (i >= 0 && !this.free && names[i]!.matches(":focus-visible")) this.to(i);
    });
    // Certains navigateurs font défiler même ce qui ne défile pas, pour montrer ce qui a le focus.
    row.addEventListener("scroll", () => (row.scrollLeft = 0));
  }

  private measure() {
    const { row, names } = this;
    const at = this.way?.to ?? Math.round(this.at);
    const boxes = names.map((b) => [b.offsetLeft, b.offsetWidth] as const);
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    this.mids = boxes.map(([left, width]) => left + width / 2);
    const [last, wide] = boxes.at(-1)!;
    this.lap = Math.max(1, last + wide + gap - boxes[0]![0]);
    // Un métier ne se voit jamais deux fois : on montre un peu moins d'un tour.
    row.style.maxWidth = names.length > 2 ? `${Math.floor(this.lap - Math.max(...boxes.map(([, width]) => width)))}px` : "";
    this.half = row.clientWidth / 2;
    if (this.free) return this.draw();
    this.way = undefined;
    this.x = this.along(at);
    this.draw();
  }
  /** D'un rang sur l'anneau (le dixième de neuf est le premier, un tour plus loin) à une place, et retour. */
  private along(rank: number) {
    const { mids, lap } = this;
    const n = mids.length;
    const i = Math.floor(rank);
    const mid = (k: number) => mids[mod(k, n)]! + Math.floor(k / n) * lap;
    return mid(i) + (mid(i + 1) - mid(i)) * (rank - i);
  }
  private rank(x: number) {
    const { mids, lap } = this;
    const n = mids.length;
    const turn = Math.floor((x - mids[0]!) / lap);
    const rest = x - turn * lap;
    let i = n - 1;
    while (i && mids[i]! > rest) i--;
    const next = i + 1 < n ? mids[i + 1]! : mids[0]! + lap;
    return turn * n + i + (rest - mids[i]!) / (next - mids[i]!);
  }
  /** Le rang où l'on en est, avec ses décimales entre deux métiers. */
  get at() {
    return this.rank(this.x);
  }
  /** Le rang de `i` le plus proche de `rank` : on prend toujours le plus court chemin, et vers la droite s'ils se valent. */
  near(i: number, rank: number) {
    const n = this.names.length;
    return Math.round(rank + n / 2 - mod(n / 2 - (i - rank), n));
  }

  /** Sa position est celle du doigt, à cet instant : ni élan, ni arrivée. */
  get stuck() {
    return this.direct && !this.way;
  }

  /** Elle s'y rend d'elle-même. */
  to(i: number, smooth = true) {
    if (this.free) return;
    const to = this.near(i, this.way?.to ?? Math.round(this.at));
    if (this.way?.to === to) return;
    if (!smooth || calm.matches) {
      this.way = undefined;
      this.x = this.along(to);
      this.speed = 0;
      this.draw();
    } else this.go(to, 7);
  }
  /** Comme si le visiteur l'avait poussée jusque-là : les flèches du clavier. */
  turn(by: number) {
    if (this.names.length < 2 || this.held) return;
    this.touched = performance.now();
    const from = this.way?.to ?? Math.round(this.at);
    this.take(false);
    this.go(from + by, 9);
  }
  private go(to: number, pull: number) {
    const gap = this.x - this.along(to);
    this.way = { to, x: this.along(to), gap, push: this.speed + pull * gap, pull, start: 0 };
    if (this.free) this.heading(mod(to, this.names.length));
    if (calm.matches) this.finish();
    else this.wake();
  }
  /** Tout de suite à l'arrivée. */
  private finish() {
    if (!this.way) return;
    const { to, x } = this.way;
    [this.x, this.speed, this.way] = [x, 0, undefined];
    this.draw();
    this.arrive(to);
  }
  private arrive(to: number) {
    if (!this.free || this.held) return;
    this.free = false;
    this.settled(mod(to, this.names.length));
  }
  private take(direct: boolean) {
    this.way = undefined;
    if (this.free) return;
    this.free = true;
    this.direct = direct;
    this.grabbed();
  }

  /**
   * Un doigt se pose : sur la rangée, ou, avec `width`, sur la fenêtre, dont une largeur fait un métier. S'il se relève sans avoir
   * bougé, c'est un toucher.
   */
  press(e: PointerEvent, width = 0, tap = () => {}) {
    if (e.button || !e.isPrimary || this.names.length < 2) return;
    clearTimeout(this.pause);
    // En plein élan, le doigt l'arrête, et ne choisit rien.
    let moving = this.free;
    if (moving) [this.way, this.speed] = [undefined, 0];
    this.held = true;
    this.slid = moving;
    let from = e.clientX;
    let [x, rank] = [this.x, this.at];
    const page = Math.round(rank);
    const marks: [time: number, x: number][] = [];
    const off = new AbortController();
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!moving) {
        const [dx, dy] = [Math.abs(m.clientX - e.clientX), Math.abs(m.clientY - e.clientY)];
        if (dx < 7 || (width && dx < dy)) return;
        moving = this.slid = true;
        this.take(!!width);
        // Depuis l'endroit où il s'est posé : un geste vif tient parfois dans un seul mouvement.
        [from, x, rank] = [e.clientX + 7 * Math.sign(m.clientX - e.clientX), this.x, this.at];
        marks.push([e.timeStamp, x]);
      }
      const by = m.clientX - from;
      this.x = width ? this.along(clamp(rank - by / width, page - 1, page + 1)) : x - by;
      marks.push([m.timeStamp, this.x]);
      this.wake();
    };
    const up = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      off.abort();
      this.held = false;
      this.touched = performance.now();
      if (!moving) return void (u.type === "pointerup" && Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) < 10 && tap());
      // Sa vitesse, sur le dernier dixième de seconde ; arrêté avant d'être levé, il n'en a plus.
      const last = marks.filter(([time]) => u.timeStamp - time < 100);
      const [a, b] = [last[0], last.at(-1)];
      this.speed = a && b && b[0] > a[0] && u.timeStamp - b[0] < 60 ? clamp((b[1] - a[1]) / Math.max(0.008, (b[0] - a[0]) / 1000), -5200, 5200) : 0;
      // Une page à la fois depuis la fenêtre ; sur la rangée, on va aussi loin que l'élan.
      if (width) {
        // Un petit balayage suffit, même sans élan ; revenu en arrière au dernier moment, on ne tourne pas.
        const gone = this.at - page;
        const back = this.speed * gone < 0 && Math.abs(this.speed) > 60;
        return this.go(page + (Math.abs(gone) > 0.12 && !back ? Math.sign(gone) : 0), 10);
      }
      const to = Math.round(this.rank(this.x + this.speed * 0.28));
      this.go(to, 3.6 + 6 * Math.exp(-Math.abs(this.along(to) - this.x) / 110));
    };
    addEventListener("pointermove", move, { signal: off.signal });
    for (const end of ["pointerup", "pointercancel"] as const) addEventListener(end, up, { signal: off.signal });
  }

  /** Deux doigts sur un trackpad, ou la molette ; `width` : au-dessus de la fenêtre, où seul compte ce qui va de côté. */
  wheel(e: WheelEvent, width = 0) {
    const side = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (e.ctrlKey || this.held || this.names.length < 2 || (width && !side)) return;
    // Sinon, Safari et Chrome y verraient « page précédente ».
    e.preventDefault();
    this.touched = performance.now();
    clearTimeout(this.pause);
    this.pause = window.setTimeout(() => {
      const page = this.spent;
      this.spent = false;
      if (!page && this.free && !this.held && !this.way) this.go(Math.round(this.at + (width ? 0.3 * Math.sign(by) : 0)), 9);
    }, 130);
    const by = (side ? e.deltaX : e.deltaY) * (e.deltaMode ? 32 : 1);
    if (this.spent || !by) return;
    this.take(!!width);
    this.speed = 0;
    if (!width) this.x += by;
    else {
      const page = Math.round(this.at);
      const rank = this.at + by / width;
      this.x = this.along(rank);
      // La moitié du chemin est faite : elle le finit seule.
      if (Math.abs(rank - page) > 0.5 || Math.abs(by) > width * 0.2) {
        this.spent = true;
        this.go(Math.abs(rank - page) > 0.5 ? Math.round(rank) : page + Math.sign(by), 9);
      }
    }
    this.wake();
  }

  private wake() {
    this.frame ||= requestAnimationFrame(this.step);
  }
  private step = (now: number) => {
    this.frame = 0;
    const { way } = this;
    if (way) {
      way.start ||= now;
      const t = (now - way.start) / 1000;
      const fade = Math.exp(-way.pull * t);
      const gap = (way.gap + way.push * t) * fade;
      this.speed = way.push * fade - way.pull * gap;
      this.x = way.x + gap;
      if (Math.abs(gap) < 0.6 && Math.abs(this.speed) < 12) return this.finish();
      this.wake();
      // Presque arrêtée, elle est arrivée : la fin de son amorti ne fait attendre personne.
      if (Math.abs(gap) < 7 && Math.abs(this.speed) < 130) this.arrive(way.to);
    }
    this.draw();
  };
  private draw() {
    const { x, lap, half, mids, names } = this;
    names.forEach((b, i) => {
      const off = mod(mids[i]! - x + lap / 2, lap) - lap / 2;
      b.style.transform = `translate3d(${(half + off - mids[i]!).toFixed(2)}px, 0, 0)`;
    });
  }
}
