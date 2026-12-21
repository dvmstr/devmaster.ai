import { GLOWS, PLATES, type Plate, type Scene } from "../../lib/stage";
import { Spring, matrix, type Pose } from "./math";
import { createRenderer, type Frame, type Slab } from "./renderer";

/**
 * Le monde en verre de l'accueil : un bloc fait de plaques, posé devant le titre, qui se découpe en logiciel.
 *
 * Il suit les états de la scène (data-state, data-scene) et lit la place des plaques dans styles/stage.css : une seule
 * source pour la version en verre et pour la version en CSS. Chaque valeur est un ressort : on change une cible, le
 * mouvement garde son élan, et tout peut être interrompu à n'importe quel moment. Dès que plus rien ne bouge, une
 * dernière image est calculée en haute qualité et la carte graphique se repose.
 */
export type Mode = "block" | "open" | "app" | "gone";
const SLABS = PLATES.filter((p) => !["chip", "x1", "x2"].includes(p));
const rest: Record<Mode, Pose> = {
  block: { x: 0, y: -1, z: 0, rx: -15, ry: 24, rz: 0, s: 1 },
  open: { x: 0, y: 3, z: 0, rx: 56, ry: 0, rz: -37, s: 0.7 },
  app: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 },
  gone: { x: 0, y: 0, z: 110, rx: -30, ry: 80, rz: 20, s: 1 },
};
const poseKeys = ["x", "y", "z", "rx", "ry", "rz", "s"] as const;
const rgb = (hex: string) => {
  const h = hex.trim().slice(1);
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
};

interface Piece { el: HTMLElement; body: HTMLElement; glass: boolean; s: Record<"x" | "y" | "w" | "h" | "z" | "t" | "r" | "on" | "solid", Spring>; color: Spring[]; size: string }

export async function createWorld(stage: HTMLElement, title: HTMLElement, canvas: HTMLCanvasElement) {
  /** Captures sur une machine sans carte graphique (scripts/og) : le temps réel, sans repli. */
  const lab = location.hash === "#lab";
  const renderer = createRenderer(canvas, lab);
  if (!renderer) return null;
  await renderer.ready();

  const object = stage.querySelector<HTMLElement>("[data-lean]")!;
  const phone = matchMedia("(max-width: 760px)");
  const pieces = new Map<Plate, Piece>();
  for (const name of PLATES) {
    const el = stage.querySelector<HTMLElement>(`.plate.p-${name}`)!;
    const spring = (x: number, k = 95, c = 15.5) => new Spring(x, x, k, c);
    pieces.set(name, {
      el, body: el.querySelector<HTMLElement>(".body")!, glass: SLABS.includes(name), size: "",
      s: { x: spring(28), y: spring(7), w: spring(44), h: spring(44), z: spring(0, 80, 13), t: spring(2.4), r: spring(10), on: spring(0, 60, 15.5), solid: spring(0, 40, 13) },
      color: [spring(1), spring(1), spring(1)],
    });
  }
  const pose = Object.fromEntries(poseKeys.map((k) => [k, new Spring(rest.block[k], rest.block[k], 48, 12)])) as Record<keyof Pose, Spring>;
  const glow = [0, 1, 2, 3, 4, 5].map(() => new Spring(0, 0, 22, 9.5));
  const light = new Spring(0, 0, 14, 7);
  const energy = new Spring(0, 0, 26, 9);
  const big = new Spring(0, 0, 34, 11.6);
  const veil = new Spring(1, 1, 420, 41); // le titre s'efface un instant quand il change de composition (téléphone)
  const lean = [new Spring(0, 0, 60, 14), new Spring(0, 0, 60, 14)] as const;
  const spin = [new Spring(0, 0, 30, 9), new Spring(0, 0, 30, 9)] as const;

  let mode: Mode = "gone";
  let time = 0, raf = 0, last = 0, awake = 0;
  let quality = lab ? 0.5 : 1, slow = 0, measured = 0, sum = 0;
  let fine = false; // écran classique et machine à l'aise : deux rayons par pixel, même en mouvement
  let broken: (() => void) | undefined;

  // La page : tailles, titre --------------------------------------------------------------------------------------
  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, unit = 1, size = [100, 58] as [number, number], cam = 230;
  const titleBox = { mid: 0, top: 0, x: 0, y: 0, w: 1, h: 1, up: 1, lift: 0 };
  const ink = document.createElement("canvas");

  /** Le titre, redessiné dans une image aux mêmes places que dans la page : c'est elle que le verre déforme. */
  function drawTitle() {
    title.style.transform = "none";
    const box = title.getBoundingClientRect();
    const style = getComputedStyle(title);
    const px = parseFloat(style.fontSize), res = Math.min(dpr, 2) * titleBox.up;
    // Chaque lettre a déjà sa place dans la page : il suffit de la lire (coupures de ligne et approche comprises).
    const glyphs: [string, number, number, string][] = [];
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const line of title.querySelectorAll<HTMLElement>("[data-line]")) {
      const node = line.firstChild!, text = node.textContent!, range = document.createRange();
      for (let i = 0; i < text.length; i++) {
        if (text[i] === " ") continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const q = range.getBoundingClientRect();
        glyphs.push([text[i]!, q.left, q.top, line.dataset.line === "2" ? "#8e8e93" : "#fff"]);
        [l, t, r, b] = [Math.min(l, q.left), Math.min(t, q.top), Math.max(r, q.right), Math.max(b, q.bottom)];
      }
    }
    const pad = px * 0.15;
    ink.width = Math.ceil((r - l + pad * 2) * res);
    ink.height = Math.ceil((b - t + pad * 2) * res);
    const c = ink.getContext("2d", { alpha: false })!;
    c.fillStyle = "#000";
    c.fillRect(0, 0, ink.width, ink.height);
    c.scale(res, res);
    c.font = `${style.fontWeight} ${px}px ${style.fontFamily}`;
    const up = c.measureText("x").fontBoundingBoxAscent;
    for (const [g, x, y, color] of glyphs) {
      c.fillStyle = color;
      c.fillText(g, x - l + pad, y - t + pad + up);
    }
    // Décalages mesurés depuis le bord haut et le milieu du titre, d'où il grandit (transform-origin: 50% 0).
    Object.assign(titleBox, { mid: box.left + box.width / 2, top: box.top, x: l - pad - box.left - box.width / 2, y: t - pad - box.top, w: r - l + pad * 2, h: b - t + pad * 2 });
    renderer!.text(ink);
  }

  function measure() {
    [W, H] = [document.documentElement.clientWidth, window.innerHeight];
    dpr = Math.max(1, window.devicePixelRatio || 1);
    size = phone.matches ? [40, 44] : [100, 58];
    cam = phone.matches ? 130 : 230;
    unit = parseFloat(getComputedStyle(object).fontSize);
    const box = stage.getBoundingClientRect();
    [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
    // En grand, le titre prend la place laissée par le logiciel : agrandi sur ordinateur, sur quatre lignes au téléphone.
    title.style.transform = "none";
    title.toggleAttribute("data-big", phone.matches && (mode === "block" || mode === "gone"));
    const text = Math.max(...[...title.querySelectorAll<HTMLElement>("[data-line]")].map((line) => { const q = document.createRange(); q.selectNodeContents(line); return q.getBoundingClientRect().width; }));
    titleBox.up = phone.matches ? 1 : Math.max(1, Math.min(1.72, (W * 0.93) / text, 1 + (H - 560) / 520));
    titleBox.lift = phone.matches ? 0 : Math.min(34, H * 0.03);
    drawTitle();
    sync(true);
    wake();
  }

  // Les cibles --------------------------------------------------------------------------------------------------------
  /** Lit la place des plaques pour l'état courant et y envoie les ressorts. */
  function sync(now = false) {
    const block = mode === "block" || mode === "gone";
    const faces = stage.hasAttribute("data-faces"), yours = stage.dataset.scene === "you";
    const n = SLABS.length, side = phone.matches ? 29 : 45, thick = side * 0.055;
    let k = 0;
    for (const p of pieces.values()) {
      const css = getComputedStyle(p.el);
      const v = (key: string) => parseFloat(css.getPropertyValue(key));
      const s = p.s;
      const off = p.el.hasAttribute("data-off") || css.visibility === "hidden" || css.display === "none";
      const set = (key: keyof Piece["s"], to: number) => (now ? s[key].set(to) : (s[key].to = to));
      if (block && p.glass) {
        set("x", (size[0] - side) / 2); set("y", (size[1] - side) / 2); set("w", side); set("h", side);
        set("r", side * 0.235); set("t", thick); set("z", (k++ - (n - 1) / 2) * (thick + 0.1) + thick / 2);
        set("on", mode === "gone" ? 0 : 1); set("solid", 0);
      } else if (off && p.glass) {
        // Inutile à ce logiciel : elle s'efface là où elle est, sans traverser l'écran.
        set("on", 0); set("solid", 0);
      } else {
        const gap = mode === "open" ? (phone.matches ? 6.4 : 12) : 0.7;
        set("x", v("--x")); set("y", v("--y")); set("w", v("--w")); set("h", v("--h")); set("r", v("--r") || 1.6);
        set("t", mode === "open" ? 1 : 0.45); set("z", v("--z") * gap + 0.45);
        set("on", off || !p.glass ? 0 : 1); set("solid", yours ? (mode === "app" ? 0.17 : 0) : faces ? 1 : 0);
        if (p.glass) (yours ? ([0.42, 0.8, 0.9] as const) : rgb(css.getPropertyValue("--bg"))).forEach((c, i) => (now ? p.color[i]!.set(c) : (p.color[i]!.to = c)));
      }
    }
  }

  function go(next: Mode, scene: Scene | "block") {
    const from = mode;
    mode = next;
    const to = rest[next];
    // Par le plus court chemin : le bloc a pu faire un tour sur lui-même.
    for (const k of ["rx", "ry", "rz"] as const) pose[k].x -= Math.round((pose[k].x - to[k]) / 360) * 360;
    for (const k of poseKeys) pose[k].to = to[k];
    if (from === "gone" && next !== "gone") {
      // Il arrive de devant, traverse le titre et se pose.
      const [x, y, z, rx, ry] = [0, -34, 118, -52, 150];
      // On change la position, pas la cible : les ressorts font le trajet.
      Object.entries({ x, y, z, rx, ry, rz: 18, s: 1 }).forEach(([k, v]) => Object.assign(pose[k as keyof Pose], { x: v, v: 0 }));
      sync(true);
      for (const p of pieces.values()) p.s.on.x = 0;
    }
    light.to = next === "gone" ? 0.4 : 1;
    big.to = next === "block" ? 1 : 0;
    if (phone.matches && title.hasAttribute("data-big") !== (next === "block" || next === "gone")) veil.to = 0;
    else veil.to = 1;
    const [a, b] = GLOWS[scene];
    [...rgb(a), ...rgb(b)].forEach((c, i) => (glow[i]!.to = c));
    sync();
    wake();
  }

  /** Une touche : le bloc encaisse, ses plaques s'écartent un instant, la lumière entre. */
  function key(force = 1) {
    if (mode !== "block") force *= 0.14;
    energy.v += 7 * force;
    pose.rx.v += (Math.random() - 0.35) * 90 * force;
    pose.ry.v += (Math.random() - 0.5) * 130 * force;
    pose.z.v += 26 * force;
    let k = -(SLABS.length - 1) / 2;
    for (const p of pieces.values()) if (p.glass) p.s.z.v += k++ * 7 * force;
    wake();
  }

  // L'image ------------------------------------------------------------------------------------------------------------
  const all = () => [...pieces.values()].flatMap((p) => [...Object.values(p.s), ...p.color]).concat(Object.values(pose), glow, light, energy, big, veil, lean, spin);
  const springs = all();
  const frame: Frame = {
    cx: 0, cy: 0, unit: 1, cam: 230, world: new Float32Array(16), inverse: new Float32Array(16), rot: new Float32Array(9),
    slabs: [], glow: [0, 0, 0], glow2: [0, 0, 0], light: 0, energy: 0, text: [0, 0, 1, 1], textK: 1,
  };

  function current(): Pose {
    const p = Object.fromEntries(poseKeys.map((k) => [k, pose[k].x])) as unknown as Pose;
    const floating = mode === "block" ? 1 : 0;
    p.rx += spin[0].x - lean[1].x * (floating ? 10 : 3.2) + floating * Math.sin(time * 0.41) * 6;
    p.ry += spin[1].x + lean[0].x * (floating ? 16 : 5) + floating * Math.sin(time * 0.33) * 22;
    if (floating) {
      // Le bloc suit la souris : une loupe qu'on promène sur le titre.
      p.x += lean[0].x * (phone.matches ? 4 : 26);
      p.y += lean[1].x * (phone.matches ? 5 : 15) + Math.sin(time * 0.8) * 0.7;
    }
    return p;
  }

  function paint(samples: number, scale: number) {
    const w = Math.round(W * scale), h = Math.round(H * scale);
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const p = current();
    const m = matrix(p);
    if (veil.to === 0 && veil.x < 0.04) {
      title.toggleAttribute("data-big");
      drawTitle();
      veil.to = 1;
    }
    title.style.opacity = veil.x > 0.995 ? "" : Math.max(0, veil.x).toFixed(3);
    const up = 1 + (titleBox.up - 1) * big.x, lift = titleBox.lift * big.x;
    title.style.transform = big.x < 0.002 ? "none" : `translateY(${lift.toFixed(2)}px) scale(${up.toFixed(4)})`;
    const [ox, oy] = [size[0] / 2, size[1] / 2];
    frame.slabs = [];
    for (const piece of pieces.values()) {
      const s = piece.s;
      if (piece.glass)
        frame.slabs.push({ x: s.x.x + s.w.x / 2 - ox, y: s.y.x + s.h.x / 2 - oy, w: Math.max(0.1, s.w.x / 2), h: Math.max(0.1, s.h.x / 2), z: s.z.x, t: Math.max(0.05, s.t.x), r: Math.max(0.1, s.r.x), on: Math.min(1, Math.max(0, s.on.x)), solid: Math.min(1, Math.max(0, s.solid.x)), color: piece.color.map((c) => c.x) } satisfies Slab);
    }
    if (mode !== "block" && mode !== "gone") {
      // Les faces (du vrai texte) suivent exactement les plaques.
      const t = [...m.world];
      for (const i of [12, 13, 14]) t[i]! *= unit;
      const head = `translate(${ox * unit}px, ${oy * unit}px) perspective(${cam * unit}px) matrix3d(${t.map((v) => v.toFixed(5)).join(",")})`;
      for (const piece of pieces.values()) {
        const s = piece.s;
        const box = `${s.w.x.toFixed(2)}em ${s.h.x.toFixed(2)}em`;
        if (box !== piece.size) {
          piece.size = box;
          [piece.body.style.width, piece.body.style.height] = box.split(" ") as [string, string];
        }
        piece.body.style.transform = `${head} translate3d(${((s.x.x - ox) * unit).toFixed(2)}px, ${((s.y.x - oy) * unit).toFixed(2)}px, ${(s.z.x * unit + 0.4).toFixed(2)}px)`;
      }
    }
    Object.assign(frame, { cx, cy, unit, cam, ...m, glow: glow.slice(0, 3).map((g) => g.x), glow2: glow.slice(3).map((g) => g.x), light: Math.max(0, light.x), energy: Math.min(1.3, Math.max(0, energy.x)) });
    frame.text = [titleBox.mid + titleBox.x * up, titleBox.top + lift + titleBox.y * up, titleBox.w * up, titleBox.h * up];
    frame.textK = Math.max(0, veil.x);
    renderer!.draw(frame, scale, samples);
  }

  const best = () => Math.min(dpr, 2);
  function tick(now: number) {
    raf = 0;
    if (renderer!.lost()) return broken?.();
    const gone = Math.min((now - last) / 1000, lab ? 0.5 : 0.05);
    const real = now - last;
    last = now;
    const paused = stage.hasAttribute("data-paused");
    const dt = paused ? 0 : gone;
    time += mode === "block" ? dt : 0;
    for (let left = dt; left > 0; left -= 1 / 180) for (const s of springs) s.step(Math.min(left, 1 / 180));

    const floating = mode === "block" && !paused;
    if (floating || now < awake || (!paused && springs.some((s) => !s.still))) {
      paint(fine ? 2 : 1, best() * quality * (dpr >= 1.5 ? 0.8 : 1));
      govern(real);
      raf = requestAnimationFrame(tick);
    } else {
      for (const s of springs) if (s.still) s.set(s.to);
      paint(4, best()); // tout est posé : une belle image, puis plus rien
    }
  }
  /** Si l'appareil peine, on calcule moins de pixels ; s'il peine encore, la scène en CSS reprend la main. */
  function govern(ms: number) {
    if (lab || ms > 1200) return; // onglet qui revient
    measured++;
    sum += ms;
    if (measured === 45 && dpr < 1.5 && sum / 45 < 17.6) fine = true;
    slow += ms > 21 ? 1 : -0.5;
    slow = Math.max(0, slow);
    if (slow > 14) {
      slow = 0;
      if (fine) fine = false;
      else if (quality > 0.55) quality = Math.max(0.5, quality * 0.8);
      else if (measured > 90 && ms > 45) broken?.();
    }
  }
  function wake(ms = 60) {
    awake = Math.max(awake, performance.now() + ms);
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  /** Rend la page telle qu'elle était : la scène en CSS peut reprendre. */
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("resize", measure);
    title.style.transform = title.style.opacity = "";
    title.removeAttribute("data-big");
    for (const p of pieces.values()) p.body.removeAttribute("style");
  }

  window.addEventListener("resize", measure, { passive: true });
  await document.fonts.ready;
  measure();

  // Essai éclair : le bloc, calculé pour de vrai. Trop lent, on n'insiste pas : la scène en CSS est là pour ça.
  if (!lab) {
    mode = "block";
    sync(true);
    const trial = () => {
      const t = performance.now();
      paint(1, best() * 0.6);
      renderer.finish();
      return performance.now() - t;
    };
    trial(); // la première image prépare la carte graphique
    const ms = trial();
    mode = "gone";
    sync(true);
    paint(1, best() * 0.6);
    if (ms > 20) {
      stop();
      return null;
    }
    if (ms > 9) quality = 0.7;
  }

  return {
    go, key, wake,
    /** La phrase s'allonge, la lumière reste dans le verre. */
    charge(v: number) { energy.to = v; wake(); },
    faces: () => { sync(); wake(); },
    /** Souris ou doigt, de -1 à 1 depuis le centre. */
    look(x: number, y: number) { lean[0].to = x; lean[1].to = y; wake(); },
    drag(dx: number, dy: number) { spin[1].to += dx * 0.42; spin[0].to -= dy * 0.36; wake(); },
    release() { spin[1].x -= Math.round(spin[1].x / 360) * 360; spin[0].to = spin[1].to = 0; wake(); },
    onBroken(f: () => void) { broken = f; },
    stop,
  };
}
export type World = NonNullable<Awaited<ReturnType<typeof createWorld>>>;
