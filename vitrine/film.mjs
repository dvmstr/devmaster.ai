/**
 * Le film d'une démo : la vraie appli, en train de servir. Le temps de la page n'avance que d'une image à la fois, quand on
 * le lui demande : le serveur peut mettre le temps qu'il veut, le film reste parfaitement fluide. Les chargements ne se voient
 * pas : pendant que l'appli attend une réponse, on ne filme pas.
 *
 * La main (un doigt au téléphone, une souris sur ordinateur) et la caméra ne sont pas dans l'image : on note leur chemin, et la
 * page les rejoue par-dessus. La vidéo ne bouge que là où l'appli bouge : elle est nette, et légère.
 *
 * On ne fait que regarder : pendant le tournage, tout ce qui écrirait dans la démo reste en suspens.
 */
export const FPS = 60;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Le même élan ici et sur la page (src/scripts/film.ts) : la vraie souris suit celle qu'on dessine. */
const ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);
const mix = (a, b, u) => a + (b - a) * u;
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;

/**
 * Fait avancer les animations de la page (ses minuteries, c'est page.clock), et dit si quelque chose y a bougé depuis la
 * dernière fois : sinon, l'image d'avant fait l'affaire.
 */
const advance = (ms) => {
  if (!window.vitrineWatch) {
    const moved = () => (window.vitrineMoved = true);
    window.vitrineWatch = new MutationObserver(moved);
    window.vitrineWatch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    // Une image qui arrive, un défilement, la souris qui passe sur autre chose, ce qu'on tape.
    for (const type of ["load", "scroll", "mouseover", "input", "focusin", "focusout"]) document.addEventListener(type, moved, true);
    document.fonts.addEventListener("loadingdone", moved);
    moved();
  }
  let moved = window.vitrineMoved || [...document.querySelectorAll("video")].some((v) => !v.paused);
  window.vitrineMoved = false;
  const roots = [document, ...[...document.querySelectorAll("*")].flatMap((e) => e.shadowRoot ?? [])];
  for (const a of roots.flatMap((r) => r.getAnimations())) {
    // Celles que mène le défilement avancent avec lui, pas avec le temps.
    if (window.ScrollTimeline && a.timeline instanceof ScrollTimeline) continue;
    const now = a.currentTime ?? 0;
    if (a.playState !== "running" || typeof now !== "number") continue;
    // Certaines bibliothèques datent leurs animations d'une horloge qui n'est pas la nôtre : elles partent de zéro.
    a.currentTime = Math.max(0, now) + ms;
    moved = true;
  }
  return moved;
};
/**
 * Rien ne charge : ni silhouette grise, ni roue qui tourne. Une annonce (« role=status ») a des mots ; un grand cadre qui n'en a
 * pas tient la place d'une page qui arrive.
 */
const loading = () => {
  const signs = "[class*=skeleton i], [class*=shimmer i], [class*=spinner i], [class*=animate-pulse], [class*=animate-spin], [aria-busy=true]";
  return [...document.querySelectorAll(`${signs}, [role=status]`)].some((e) => {
    const r = e.getBoundingClientRect();
    const seen = e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.height > 8 && r.width > 8 && r.bottom > 0 && r.top < innerHeight;
    return seen && (e.matches(signs) || (r.height > innerHeight * 0.3 && !e.innerText.trim()));
  });
};
/** Ce qui défile, autour d'un élément ou dans la page, dans le sens voulu. */
const scroller = (e, axis) => {
  const [size, seen, flow] = axis === "x" ? ["scrollWidth", "clientWidth", "overflowX"] : ["scrollHeight", "clientHeight", "overflowY"];
  const can = (s) => s[size] > s[seen] + 8 && (s === document.scrollingElement || /auto|scroll|overlay/.test(getComputedStyle(s)[flow]));
  for (let p = e; p; p = p.parentElement) if (can(p)) return p;
  const all = [...document.querySelectorAll("body *")].filter((s) => can(s) && s.checkVisibility()).sort((a, b) => b[seen] * b.clientHeight - a[seen] * a.clientHeight);
  return can(document.scrollingElement) ? document.scrollingElement : (all[0] ?? document.scrollingElement);
};
/** On peut le toucher là, maintenant : il est dans l'écran, et rien n'est posé dessus. */
export const free = (e) => {
  const r = e.getBoundingClientRect();
  const [l, t] = [Math.max(0, r.left), Math.max(0, r.top)];
  const [x, y] = [(l + Math.min(innerWidth, r.right)) / 2, (t + Math.min(innerHeight, r.bottom)) / 2];
  if (r.right < 8 || r.bottom < 8 || r.left > innerWidth - 8 || r.top > innerHeight - 8) return false;
  const top = document.elementFromPoint(x, y);
  return !!top && (top === e || e.contains(top) || (getComputedStyle(e).pointerEvents === "none" && top.contains(e)));
};
/** L'écran d'avant, posé sur le nouveau : il se fond, ou s'ouvre à partir de ce qu'on a touché. */
const cover = async ([picture, box]) => {
  const bytes = Uint8Array.from(atob(picture), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height, canvas.popover] = [image.width, image.height, "manual"];
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", maxWidth: "none", maxHeight: "none", margin: "0", padding: "0", border: "0", background: "none", pointerEvents: "none", zIndex: "2147483647" });
  document.documentElement.append(canvas);
  canvas.showPopover?.();
  const g = canvas.getContext("2d");
  const k = image.width / innerWidth;
  window.vitrineCover = (u) => {
    if (u >= 1) return canvas.remove();
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!box) canvas.style.opacity = String(1 - u);
    g.drawImage(image, 0, 0);
    if (!box) return;
    const [x, y, w, h] = [box.x * (1 - u), box.y * (1 - u), box.width + (innerWidth - box.width) * u, box.height + (innerHeight - box.height) * u].map((v) => v * k);
    const hole = (color, blur) => {
      [g.shadowColor, g.shadowBlur] = [color, blur];
      g.beginPath();
      g.roundRect(x, y, w, h, 14 * k * (1 - u));
      g.fill();
    };
    // Une ombre autour de ce qui s'ouvre, puis le trou.
    g.fillStyle = "#000";
    hole(`rgb(0 0 0 / ${0.55 * (1 - u)})`, 40 * k);
    g.globalCompositeOperation = "destination-out";
    hole("transparent", 0);
  };
  window.vitrineCover(0);
};

export class Film {
  n = 0;
  /** Chaque trajet : quand il commence, combien il dure, où il mène. La caméra : le centre, et de combien elle s'approche. */
  camera = [];
  hand = [];
  taps = [];
  at;
  view;

  /**
   * `find` : ce que désigne un guide ; `write` : reçoit chaque image ; `check` : l'écran où l'on arrive est-il le bon ? `stride` :
   * une image sur combien (1 ; davantage pour régler un guide plus vite). `alive` : la page se redessine sans qu'on puisse le
   * savoir (une carte 3D).
   */
  constructor(page, { width, height, scale, touch, find, write, check, alive, stride = 1 }) {
    Object.assign(this, { page, width, height, scale, touch, find, write, check, alive, stride });
    this.at = { x: width * 0.62, y: height * 0.78 };
    this.view = { x: width / 2, y: height / 2, z: 1 };
  }
  get t() {
    return round(this.n / FPS, 3);
  }

  /** Le temps s'arrête : à partir d'ici, c'est nous qui le faisons avancer. */
  async open() {
    const { page } = this;
    this.cdp = await page.context().newCDPSession(page);
    await this.cdp.send("Animation.enable");
    await this.cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
    // Un peu plus tard que maintenant ; sur un serveur occupé, « maintenant » est vite passé.
    for (const ahead of [250, 1500, 8000])
      if (await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + ahead)).then(() => true, (e) => (ahead < 8000 ? false : Promise.reject(e)))) break;
  }
  async tick(ms = 1000 / FPS) {
    // Des millièmes de seconde entiers, sans que l'arrondi s'accumule.
    this.time = (this.time ?? 0) + ms;
    const step = Math.round(this.time) - (this.done ?? 0);
    this.done = Math.round(this.time);
    // Une carte 3D se redessine à chaque battement de l'horloge, et c'est long : un seul par image.
    await (this.alive ? this.page.clock.fastForward(step) : this.page.clock.runFor(step));
    this.moved = (await this.page.evaluate(advance, step)) || this.moved;
  }
  /**
   * Une image, à la définition des meilleurs écrans : sans `clip`, le navigateur la rendrait trois fois plus petite. Pour la
   * vidéo, un JPEG à peine compressé : l'œil n'y voit rien, et le robot va plus vite. Le cadre se compte depuis le haut de la
   * page : quand elle défile, il descend avec elle.
   */
  async picture(format = "jpeg") {
    const [x, y] = await this.page.evaluate(() => [visualViewport.pageLeft, visualViewport.pageTop]);
    const clip = { x, y, width: this.width, height: this.height, scale: this.scale };
    return (await this.cdp.send("Page.captureScreenshot", { format, quality: 97, optimizeForSpeed: true, clip })).data;
  }
  /** Laisse l'appli finir ce qu'elle va chercher, sans filmer : ni attente, ni silhouette grise. */
  async quiet(limit = 30_000) {
    const start = Date.now();
    for (let calm = 0; calm < 3; ) {
      if (Date.now() - start > limit) throw new Error("l'écran n'arrive pas");
      const waits = [...this.page.pending.values()].some(({ since, answered }) => Date.now() - since < (answered ? 2500 : 15_000));
      if (waits || (await this.page.evaluate(loading).catch(() => true))) {
        calm = 0;
        await wait(40);
        // Certaines n'affichent la réponse qu'à la prochaine minuterie.
        await this.tick(16).catch(() => {});
      } else {
        calm++;
        await wait(20);
      }
    }
  }
  /** Tourne. `during` : ce qui se passe à chaque image, de 0 à 1 ; `alive` : et cela se voit. */
  async roll(ms, during, alive = !!during) {
    const count = Math.max(1, Math.round((ms / 1000) * FPS));
    const jump = this.alive ? this.stride : 1;
    for (let i = jump; i < count + jump; i += jump) {
      await during?.(Math.min(1, i / count));
      await this.tick((jump * 1000) / FPS);
      const n = this.n;
      this.n += jump;
      if (n % this.stride && jump === 1) continue;
      // Rien n'a bougé : la même image. Par prudence, on en reprend quand même une de temps en temps.
      if (alive || this.alive || this.moved || !this.last || ++this.same > 20) [this.last, this.moved, this.same] = [Buffer.from(await this.picture(), "base64"), false, 0];
      await this.write(this.last);
    }
  }

  // ---------- La main ----------

  async reach(x, y, ms = 720) {
    const from = this.at;
    this.hand.push([this.t, round(ms / 1000, 3), round(x), round(y)]);
    await this.roll(ms, this.touch ? undefined : (u) => this.page.mouse.move(mix(from.x, x, ease(u)), mix(from.y, y, ease(u))), false);
    this.at = { x, y };
  }
  /** Là où l'on touche : le milieu de ce qu'on en voit, ou un point de l'élément. S'il est plus loin dans la page, on y va. */
  async place(name, spot) {
    let e = await this.find(name);
    // Il arrive peut-être : sur un serveur occupé, l'appli a parfois un temps de retard.
    for (const start = Date.now(); !e && Date.now() - start < 6000; e = await this.find(name)) {
      await wait(60);
      await this.tick(16).catch(() => {});
    }
    if (e && !(await e.evaluate(free))) {
      const { y, height } = (await e.boundingBox()) ?? {};
      if (height) await this.scroll({ in: name, y: y + height / 2 - this.height * 0.45 });
      e = await this.find(name);
    }
    const box = await e?.boundingBox();
    if (!box) throw new Error(`introuvable : ${name}`);
    const [l, r, t, b] = [Math.max(0, box.x), Math.min(this.width, box.x + box.width), Math.max(0, box.y), Math.min(this.height, box.y + box.height)];
    const seen = { x: l, y: t, width: r - l, height: b - t };
    const [u, v] = spot ?? [0.5, 0.5];
    return { e, at: box, box: seen, x: l + seen.width * u, y: t + seen.height * v };
  }
  async press(x, y) {
    if (this.touch) await this.page.touchscreen.tap(x, y);
    else await this.page.mouse.click(x, y);
  }

  // ---------- Ce qu'un guide peut demander ----------

  /** Toucher quelque chose. `open` : on entre dedans ; sinon, l'écran d'après se fond. `stay` : on reste sur le même écran. */
  async tap(step) {
    const to = await this.place(step.tap, step.spot);
    if (step.zoom !== 0 && !step.still) await this.look({ x: to.x, y: to.y, z: step.zoom ?? 1.22 }, 900);
    await this.reach(to.x, to.y, step.ms ?? 760);
    this.taps.push([this.t, round(this.t + 0.15, 3)]);
    await this.roll(150);
    const before = step.stay ? undefined : await this.picture();
    // Une étiquette s'est peut-être déplacée au passage de la main.
    const [was, now] = [to.at, (await to.e.boundingBox()) ?? to.at];
    const [dx, dy] = [now.x - was.x, now.y - was.y].map((d) => (Math.abs(d) > 40 ? 0 : d));
    await this.press(to.x + dx, to.y + dy);
    await wait(60);
    await this.quiet();
    if (before) await this.turn(before, step.open && to.box);
    await this.roll(step.hold ?? (step.stay ? 500 : 900));
  }
  /** Changer d'écran sans rien toucher : là où l'appli n'a pas de bouton à montrer. */
  async go({ go, hold }) {
    const before = await this.picture();
    await this.page.goto(new URL(go, this.page.url()).href, { waitUntil: "domcontentloaded" });
    await this.quiet();
    await this.turn(before);
    await this.roll(hold ?? 900);
  }
  /** L'écran d'avant laisse la place : il se fond, ou s'ouvre depuis `box`. La caméra reprend de la hauteur. */
  async turn(before, box) {
    await this.check?.();
    await this.page.evaluate(cover, [before, box || undefined]);
    this.look(undefined, box ? 800 : 700);
    await this.roll(box ? 520 : 240, (u) => this.page.evaluate((v) => window.vitrineCover(v), box ? 1 - (1 - u) ** 3.2 : u));
    await this.page.evaluate(() => window.vitrineCover(1));
  }
  /** Faire défiler, avec l'élan d'un doigt : on pousse, on lâche, ça glisse. De tant, ou jusqu'à quelque chose. */
  async scroll(step) {
    const axis = step.x ? "x" : "y";
    let far = step[axis];
    if (typeof far !== "number") {
      const goal = await (await this.find(far))?.boundingBox();
      if (!goal) throw new Error(`introuvable : ${far}`);
      far = axis === "x" ? goal.x + Math.min(goal.width / 2, 60) - this.width * 0.55 : goal.y + goal.height / 2 - this.height * 0.45;
    }
    const around = step.in && (await (await this.find(step.in)).elementHandle());
    const box = await this.page.evaluateHandle(`(${scroller})`).then((f) => this.page.evaluateHandle(([f, e, axis]) => f(e, axis), [f, around ?? null, axis]));
    const from = await box.evaluate((e, axis) => (axis === "x" ? e.scrollLeft : e.scrollTop), axis);
    const max = await box.evaluate((e, axis) => (axis === "x" ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight), axis);
    const go = Math.max(0, Math.min(max, from + far)) - from;
    if (Math.abs(go) < 2) return;
    const sign = Math.sign(go);
    const D = Math.abs(go);
    const push = Math.min(D * 0.42, axis === "x" ? this.width * 0.42 : this.height * 0.36);
    const [ramp, glide] = [0.28, 0.42];
    const speed = (D - push) / glide;
    const power = Math.max(1.15, (speed * ramp) / push);
    const total = ramp + glide * 5.2;
    const area = await box.evaluate((e) => (e === document.scrollingElement ? { x: 0, y: 0, width: innerWidth, height: innerHeight } : e.getBoundingClientRect().toJSON()));
    if (this.touch) {
      const start = {
        x: axis === "x" ? this.width * (sign > 0 ? 0.8 : 0.3) : this.width * 0.7,
        y: axis === "y" ? this.height * (sign > 0 ? 0.68 : 0.34) : Math.min(this.height * 0.72, Math.max(area.y, 0) + Math.min(area.height, this.height - area.y) * 0.45),
      };
      await this.reach(start.x, start.y, step.ms ?? 520);
      this.taps.push([this.t, round(this.t + ramp, 3)]);
    } else if (step.reach !== false && (this.at.x < area.x || this.at.x > area.x + area.width || this.at.y < area.y || this.at.y > area.y + area.height)) {
      await this.reach(Math.min(this.width * 0.8, area.x + area.width * 0.55), Math.min(this.height * 0.75, Math.max(area.y, 0) + area.height * 0.4));
    }
    if (this.touch) {
      // Le doigt accompagne ce qu'il pousse, puis se lève.
      const to = { x: this.at.x - (axis === "x" ? sign * push : 0), y: this.at.y - (axis === "y" ? sign * push : 0) };
      this.hand.push([this.t, ramp, round(to.x), round(to.y), power]);
      this.at = to;
    }
    await this.roll(total * 1000, async (u) => {
      const s = u * total;
      const gone = s < ramp ? push * (s / ramp) ** power : push + (D - push) * (1 - Math.exp(-(s - ramp) / glide));
      await box.evaluate((e, [axis, v]) => (axis === "x" ? (e.scrollLeft = v) : (e.scrollTop = v)), [axis, from + sign * (u === 1 ? D : gone)]);
    });
    await this.quiet();
    await this.roll(step.hold ?? 250);
  }
  /** Écrire, au rythme d'une main. */
  async type({ type, hold }) {
    let seed = 7;
    for (const c of type) {
      await this.page.keyboard.type(c);
      seed = (seed * 16807) % 2147483647;
      await this.roll(34 + (seed % 46) + (/[ ,.!?]/.test(c) ? 50 : 0));
    }
    await this.roll(hold ?? 500);
  }
  /** La caméra s'approche de quelque chose, ou reprend de la hauteur. Elle bouge pendant que le reste continue. */
  look(to, ms = 1100) {
    // De loin, on voit tout : elle regarde le milieu, sinon le prochain trajet partirait de travers.
    const next = to && to.z !== 1 ? to : { x: this.width / 2, y: this.height / 2, z: 1 };
    if (Math.abs(next.z - this.view.z) < 0.01 && next.z === 1) return;
    this.view = next;
    this.camera.push([this.t, round(ms / 1000, 3), round(next.x), round(next.y), round(next.z, 3)]);
  }
  /** Promener la souris (ou le doigt appuyé), d'un point à un autre ou d'un élément à un autre : tourner autour d'une maquette. */
  async drag({ drag, button, ms = 1600, hold }) {
    const ends = drag.length === 2 ? [await this.place(drag[0]), await this.place(drag[1])].flatMap((p) => [p.x, p.y]) : drag;
    const [x, y, X, Y] = ends;
    await this.reach(x, y);
    if (button) await this.page.mouse.move(x, y).then(() => this.page.mouse.down({ button }));
    this.taps.push([this.t, round(this.t + ms / 1000, 3)]);
    this.hand.push([this.t, round(ms / 1000, 3), X, Y]);
    await this.roll(ms, (u) => this.page.mouse.move(mix(x, X, ease(u)), mix(y, Y, ease(u))));
    if (button) await this.page.mouse.up({ button });
    this.at = { x: X, y: Y };
    await this.roll(hold ?? 500);
  }
  async hover({ hover, spot, ms, zoom, hold }) {
    const to = await this.place(hover, spot);
    if (zoom) this.look({ x: to.x, y: to.y, z: zoom });
    await this.reach(to.x, to.y, ms);
    await this.roll(hold ?? 500);
  }

  async play(steps) {
    for (const step of steps) {
      try {
        if (step.tap && !(step.go && !(await this.find(step.tap)))) await this.tap(step);
        else if (step.go) await this.go(step);
        else if (step.hover) await this.hover(step);
        else if (step.drag) await this.drag(step);
        else if (step.type) await this.type(step);
        else if (step.x || step.y) await this.scroll(step);
        else if (step.look !== undefined) {
          const to = step.look && (await this.place(step.look, step.spot));
          this.look(to && { x: to.x, y: to.y, z: step.zoom ?? 1.4 }, step.ms);
          await this.roll(step.hold ?? 600);
        } else await this.roll(step.hold ?? 600);
      } catch (e) {
        if (!step.maybe) throw new Error(`${JSON.stringify(step).slice(0, 90)} : ${e.message.split("\n")[0]}`);
      }
    }
    return { length: this.t, camera: this.camera, hand: this.hand, taps: this.taps };
  }
}
