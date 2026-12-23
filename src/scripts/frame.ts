/**
 * La fenêtre : une vraie démo, filmée par le robot (vitrine/robot.mjs). D'abord sa première image, celle que l'Excel devient ;
 * puis la vidéo prend sa place, au même endroit. La caméra et la main sont rejouées par-dessus (track.ts).
 */
import type { Shot as Sheet } from "./excel";
import { view, type Track } from "./track";

export interface Shot extends Sheet, Track {
  /** Les noms de la première image et de la vidéo. */
  src: string;
  film: string;
}
export interface Demo {
  slug: string;
  trade: string;
  /** Le titre de son premier écran, et son menu : le nom du fichier et les onglets de l'Excel. */
  title: string;
  tabs: string[];
  phone?: Shot;
  wide?: Shot;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Assez de place pour le format ordinateur. */
export const roomy = matchMedia("(min-width: 900px) and (min-height: 520px)");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const make = <T extends keyof HTMLElementTagNameMap>(tag: T, props: Partial<HTMLElementTagNameMap[T]> = {}) => Object.assign(document.createElement(tag), props);
/** Le visiteur a demandé qu'on économise ses données : la première image suffira. */
const thrifty = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

const decoded = (image: HTMLImageElement) => Promise.race([image.decode(), wait(10_000).then(() => Promise.reject(new Error("la première image n'arrive pas")))]);

/** Une appli claire ? Le doigt s'y dessine en sombre. */
function bright(image: HTMLImageElement) {
  const g = Object.assign(document.createElement("canvas"), { width: 4, height: 4 }).getContext("2d", { willReadFrequently: true });
  if (!g || !image.naturalWidth) return false;
  g.drawImage(image, 0, 0, 4, 4);
  const { data } = g.getImageData(0, 0, 4, 4);
  return data.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / 48 > 140;
}

/** Les vidéos sont petites : on les prend en entier, elles ne s'arrêtent jamais en route. */
const reels = new Map<string, Promise<string>>();
const reel = (name: string) => {
  if (!reels.has(name))
    reels.set(
      name,
      fetch(`/vitrine/img/${name}.mp4`)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${r.url}`))))
        .then((b) => URL.createObjectURL(new Blob([b], { type: "video/mp4" })))
        // Le réseau reviendra peut-être.
        .catch((e) => (reels.delete(name), Promise.reject(e))),
    );
  return reels.get(name)!;
};

export class Frame {
  demo!: Demo;
  /** La première image : l'Excel y puise ce que ses cases deviennent. */
  photo!: HTMLImageElement;
  private scene?: HTMLElement;
  /** Une seule vidéo, pour tous les films : une fois lancée d'un toucher, l'iPhone la laisse repartir seule. */
  private video = make("video", { muted: true, playsInline: true, disableRemotePlayback: true, ariaHidden: "true" });
  private at?: ReturnType<typeof view>;
  private hand = make("i", { id: "hand", hidden: true });
  private turn = 0;
  private stopped?: () => void;
  /** Où en est le film, de 0 à 1. */
  progress: (part: number) => void = () => {};

  constructor(readonly place: HTMLElement) {
    place.append(this.hand);
    // Safari ne lit que les attributs pour décider s'il laisse une vidéo partir seule.
    for (const a of ["muted", "playsinline"]) this.video.setAttribute(a, "");
    new ResizeObserver(() => this.fit()).observe(place);
  }

  shot(demo = this.demo): Shot {
    return (roomy.matches ? (demo.wide ?? demo.phone) : (demo.phone ?? demo.wide))!;
  }
  /** Où l'appli est posée dans la fenêtre, avant que la caméra ne bouge : son échelle. */
  get scale() {
    const { w, h } = this.shot();
    return Math.max(this.place.clientWidth / w, this.place.clientHeight / h);
  }
  get left() {
    return (this.place.clientWidth - this.shot().w * this.scale) / 2;
  }
  private fit() {
    if (!this.demo) return;
    this.at = view(this.shot(), this.place.clientWidth, this.place.clientHeight);
    this.pose(this.hand.hidden ? 0 : this.video.currentTime);
  }
  /** Pose l'image et la main comme elles étaient à la seconde `t`. */
  private pose(t: number) {
    if (!this.at || !this.scene) return;
    const { x, y, z, hand } = this.at(t);
    this.scene.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`;
    this.hand.style.transform = `translate3d(${hand.x}px, ${hand.y}px, 0) scale(${hand.down ? 0.8 : 1})`;
    this.hand.style.opacity = String(this.hand.classList.contains("mouse") ? 1 : hand.near);
    this.progress(t / this.shot().length);
  }

  /** Va chercher sa première image, et sa vidéo pendant qu'on y est. Sans image, une démo ne se montre pas. */
  async fetch(demo: Demo) {
    const { src, film } = this.shot(demo);
    const picture = make("picture");
    const image = make("img", { alt: "", decoding: "async", draggable: false });
    picture.append(make("source", { type: "image/avif", srcset: `/vitrine/img/${src}.avif` }), image);
    image.src = `/vitrine/img/${src}.webp`;
    if (!calm.matches && !thrifty()) reel(film).catch(() => {});
    await decoded(image);
    return picture;
  }
  /** Montre une démo, arrêtée sur sa première image. Si elle n'arrive pas, celle d'avant reste. */
  async open(demo: Demo) {
    const turn = ++this.turn;
    const picture = await this.fetch(demo);
    if (turn !== this.turn) return;
    const scene = make("div", { className: "scene" });
    scene.append(picture);
    this.scene?.remove();
    this.place.prepend(scene);
    this.take(demo, scene);
  }
  /** La toute première est déjà dans la page. */
  adopt(demo: Demo) {
    this.take(demo, this.place.querySelector<HTMLElement>(".scene")!);
    if (!calm.matches && !thrifty()) reel(this.shot().film).catch(() => {});
    return decoded(this.photo);
  }
  private take(demo: Demo, scene: HTMLElement) {
    this.stop();
    this.demo = demo;
    this.scene = scene;
    this.photo = scene.querySelector("img")!;
    const { w, h } = this.shot();
    Object.assign(scene.style, { width: `${w}px`, height: `${h}px` });
    this.place.ariaLabel = `${demo.trade} : ${demo.title}`;
    this.hand.classList.toggle("mouse", this.shot() === demo.wide);
    this.hand.hidden = true;
    this.fit();
  }

  /** Joue le film ; rend la main quand il est fini, ou qu'on l'arrête. */
  async play(): Promise<"fini" | "coupé"> {
    let cut = false;
    const stop = new Promise<void>((r) => (this.stopped = () => ((cut = true), r())));
    const { film, length } = this.shot();
    const scene = this.scene!;
    const still = async (ms: number) => (await Promise.race([wait(ms), stop]), cut ? "coupé" : "fini") as "fini" | "coupé";
    const late = Promise.race([wait(8000), stop]).then(() => undefined);
    const src = calm.matches || thrifty() ? undefined : await Promise.race([reel(film).catch(() => undefined), late]);
    if (cut) return "coupé";
    // Pas de vidéo : on regarde la première image un moment.
    if (!src) return still(calm.matches ? 1e9 : 5000);

    const { video } = this;
    video.style.opacity = "0";
    video.src = src;
    scene.append(video);
    const started = await this.start(stop);
    if (cut) return "coupé";
    if (!started) return "fini";
    this.hand.hidden = false;
    this.hand.classList.toggle("dark", bright(this.photo));
    let frame = 0;
    const loop = () => {
      // Tant que rien n'est peint, on voit la première image.
      if (video.currentTime > 0) video.style.opacity = "";
      this.pose(video.currentTime);
      frame = requestAnimationFrame(loop);
    };
    loop();
    const back = () => !document.hidden && !video.ended && !this.paused && void video.play().catch(() => {});
    document.addEventListener("visibilitychange", back);
    const ended = new Promise((r) => video.addEventListener("ended", r, { once: true }));
    // Si quelque chose la bloque pour de bon, le spectacle continue.
    const stuck = (async () => {
      for (let last = -1, tries = 0; tries < 8; ) {
        await wait(1000);
        if (this.paused || document.hidden || video.currentTime !== last) [last, tries] = [video.currentTime, 0];
        else tries++;
      }
    })();
    await Promise.race([ended, stop, stuck]);
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", back);
    if (!cut) this.pose(length);
    return cut ? "coupé" : "fini";
  }
  /**
   * Lance la vidéo. En économie d'énergie, l'iPhone attend un geste : au premier toucher, n'importe où, elle part ; d'ici là, on
   * regarde la première image un moment, puis on passe à la suite.
   */
  private async start(stop: Promise<void>) {
    const { video } = this;
    if (await video.play().then(() => true, () => false)) return true;
    const off = new AbortController();
    const touched = new Promise<boolean>((done) => {
      for (const type of ["touchend", "click", "keydown"]) addEventListener(type, () => void video.play().then(() => done(true), () => {}), { signal: off.signal });
    });
    const started = await Promise.race([touched, stop.then(() => false), wait(5000).then(() => false)]);
    off.abort();
    return started;
  }
  paused = false;
  /** Un toucher : le film s'arrête, et repart. */
  toggle() {
    if (this.hand.hidden || this.video.ended) return;
    this.paused = !this.paused;
    this.place.classList.toggle("paused", this.paused);
    if (this.paused) this.video.pause();
    else void this.video.play().catch(() => {});
  }
  /** On passe à autre chose. */
  stop() {
    this.stopped?.();
    this.stopped = undefined;
    this.video.pause();
    this.paused = false;
    this.place.classList.remove("paused");
  }
  /** Revient à la première image, sans à-coup. */
  rewind() {
    this.stop();
    const { video, scene } = this;
    if (!scene || this.hand.hidden) return;
    this.hand.hidden = true;
    const from = scene.style.transform;
    this.pose(0);
    if (!calm.matches) {
      scene.animate([{ transform: from }, { transform: scene.style.transform }], { duration: 320, easing: "cubic-bezier(0.3, 0, 0.2, 1)" });
      video.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260 });
    }
    video.style.opacity = "0";
  }
}
