/**
 * Un planning qui se touche : on déplace une affectation du doigt, de la souris ou aux flèches ; elle prend la place libre,
 * ou échange la sienne avec une autre de même durée ; sinon elle revient. Les cases portent leur place dans `data-r`
 * (ligne), `data-c` (jour) et `data-n` (durée) ; `data-k="o"` (une absence) ne bouge pas.
 */
export interface Schedule {
  /** Déplace une affectation ; faux si la place est prise. */
  move(job: HTMLElement, r: number, c: number): boolean;
  /** Le visiteur y a-t-il déjà touché ? */
  touched: boolean;
  jobs: HTMLElement[];
}
/** Une nouvelle place pour certaines affectations. */
export type Change = Map<HTMLElement, { r: number; c: number }>;

const still = matchMedia("(prefers-reduced-motion: reduce)");

/** `moved` : c'est fait, voici qui est concerné ; `refuse` : une règle l'interdit (et le dit). */
export function schedule(week: HTMLElement, size: { rows: number; days: number }, moved: (rows: number[]) => void, refuse: (next: Change) => boolean = () => false): Schedule {
  const jobs = [...week.querySelectorAll<HTMLElement>(".job")];
  const at = (el: HTMLElement) => ({ r: +el.dataset.r!, c: +el.dataset.c!, n: +el.dataset.n! });
  const put = (el: HTMLElement, r: number, c: number) => {
    Object.assign(el.dataset, { r, c });
    el.style.gridArea = `${r + 2} / ${c + 2} / auto / span ${el.dataset.n}`;
    name(el);
  };
  /** Pour les lecteurs d'écran : « Port, Karim, lun. 4 – mer. 6 ». */
  const [people, dates] = [".who", ".day"].map((s) => [...week.querySelectorAll(s)]) as [Element[], Element[]];
  const date = (c: number) => [...(dates[c]?.childNodes ?? [])].map((n) => n.textContent).join(" ").trim();
  function name(el: HTMLElement) {
    const { r, c, n } = at(el);
    el.setAttribute("aria-label", [el.textContent, people[r]?.textContent, n > 1 ? `${date(c)} – ${date(c + n - 1)}` : date(c)].join(", "));
  }
  jobs.forEach(name);
  const runs = new WeakMap<HTMLElement, number>();
  const shift = new WeakMap<HTMLElement, [x: number, y: number, scale: number]>();
  const show = (el: HTMLElement, x: number, y: number, s: number) => {
    shift.set(el, [x, y, s]);
    el.style.transform = x || y || s !== 1 ? `translate3d(${x}px, ${y}px, 0) scale(${s})` : "";
  };

  /** Ramène l'élément à sa place dans la grille, en ressort, avec l'élan qu'il avait. */
  function settle(el: HTMLElement, v: [number, number] = [0, 0], k = 300, damping = 0.74) {
    cancelAnimationFrame(runs.get(el) ?? 0);
    let [x, y, s] = shift.get(el) ?? [0, 0, 1];
    let [vx, vy] = v;
    let then = performance.now();
    const drag = 2 * damping * Math.sqrt(k);
    const step = (now: number) => {
      for (let left = Math.min(0.04, (now - then) / 1000); left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        vx -= (k * x + drag * vx) * h;
        vy -= (k * y + drag * vy) * h;
        x += vx * h;
        y += vy * h;
        s += (1 - s) * h * 16;
      }
      then = now;
      if (Math.abs(x) + Math.abs(y) + (Math.abs(vx) + Math.abs(vy)) / 20 < 0.3 && Math.abs(s - 1) < 0.003) {
        show(el, 0, 0, 1);
        el.classList.remove("held");
      } else {
        show(el, x, y, s);
        runs.set(el, requestAnimationFrame(step));
      }
    };
    if (still.matches) return void (show(el, 0, 0, 1), el.classList.remove("held"));
    runs.set(el, requestAnimationFrame(step));
  }

  /** Change la place sans que l'œil voie un saut : l'élément part d'où il est. */
  function place(el: HTMLElement, r: number, c: number) {
    const a = el.getBoundingClientRect();
    put(el, r, c);
    const s = shift.get(el)?.[2] ?? 1;
    show(el, 0, 0, 1);
    const b = el.getBoundingClientRect();
    show(el, a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2, s);
  }

  function move(job: HTMLElement, r: number, c: number, v?: [number, number]) {
    const was = at(job);
    const hit = jobs.filter((o) => o !== job && at(o).r === r && at(o).c < c + was.n && at(o).c + at(o).n > c);
    const free = job.dataset.k !== "o" && r >= 0 && r < size.rows && c >= 0 && c + was.n <= size.days;
    const swap = hit.length === 1 && hit[0]!.dataset.k !== "o" && at(hit[0]!).n === was.n;
    const next: Change = new Map([[job, { r, c }]]);
    if (swap) next.set(hit[0]!, { r: was.r, c: was.c });
    const elsewhere = r !== was.r || c !== was.c;
    const ok = free && (!hit.length || swap) && !(elsewhere && refuse(next));
    if (ok && swap) {
      place(hit[0]!, was.r, was.c);
      hit[0]!.classList.add("held");
      settle(hit[0]!, [0, 0], 220, 0.82);
    }
    if (ok) place(job, r, c);
    settle(job, v);
    if (ok && elsewhere) moved(swap ? [r, was.r] : [r]);
    return ok;
  }

  const self: Schedule = { move, touched: false, jobs };
  for (const job of jobs) {
    job.addEventListener("pointerdown", async (e) => {
      if (job.dataset.k === "o" || e.button) return;
      self.touched = true;
      // Un grand planning défile sous le doigt : pour y prendre une affectation, on appuie un instant.
      if (e.pointerType === "touch" && (week.scrollWidth > week.clientWidth || week.scrollHeight > week.clientHeight)) {
        const held = await new Promise<boolean>((done) => {
          const timer = setTimeout(done, 240, true);
          for (const name of ["pointerup", "pointercancel"]) job.addEventListener(name, () => (clearTimeout(timer), done(false)), { once: true });
        });
        if (!held) return;
        const stop = (t: TouchEvent) => t.preventDefault();
        week.addEventListener("touchmove", stop, { passive: false });
        for (const name of ["pointerup", "pointercancel"]) job.addEventListener(name, () => week.removeEventListener("touchmove", stop), { once: true });
        navigator.vibrate?.(8);
      }
      e.preventDefault();
      job.focus({ preventScroll: true });
      job.setPointerCapture(e.pointerId);
      cancelAnimationFrame(runs.get(job) ?? 0);
      const [x0, y0] = shift.get(job) ?? [0, 0];
      let last = e;
      let v: [number, number] = [0, 0];
      job.classList.add("held");
      show(job, x0, y0, 1.045);
      const drag = (m: PointerEvent) => {
        const dt = Math.max(1, m.timeStamp - last.timeStamp) / 1000;
        // Plafonnée : deux mouvements dans la même milliseconde donneraient une vitesse absurde.
        const speed = (was: number, d: number) => Math.max(-2500, Math.min(2500, (was + d / dt) / 2));
        v = [speed(v[0], m.clientX - last.clientX), speed(v[1], m.clientY - last.clientY)];
        last = m;
        show(job, x0 + m.clientX - e.clientX, y0 + m.clientY - e.clientY, 1.045);
      };
      const drop = () => {
        job.removeEventListener("pointermove", drag);
        // Où est-on, en cases ? D'après l'écart avec sa place actuelle.
        const { r, c, n } = at(job);
        const [x, y] = shift.get(job)!;
        const { marginLeft, marginTop } = getComputedStyle(job);
        const box = { w: job.offsetWidth + 2 * parseFloat(marginLeft), h: job.offsetHeight + 2 * parseFloat(marginTop) };
        move(job, r + Math.round(y / box.h), c + Math.round(x / (box.w / n)), v);
      };
      job.addEventListener("pointermove", drag);
      for (const name of ["pointerup", "pointercancel"] as const) job.addEventListener(name, drop, { once: true });
    });
    job.addEventListener("keydown", (e) => {
      const way = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (!way) return;
      e.preventDefault();
      self.touched = true;
      const { r, c } = at(job);
      move(job, r + way[0]!, c + way[1]!);
    });
  }
  return self;
}
