/**
 * La barre : on y écrit son idée, comme à une IA. Elle montre l'exemple entre deux démos (une idée s'écrit, un logiciel arrive),
 * puis elle attend celle du visiteur. Envoyer : le message s'envole au-dessus d'elle, et elle se partage en deux, WhatsApp ou
 * e-mail. Rien ne part d'ici : l'application choisie s'ouvre, le message déjà écrit.
 */
interface Talk {
  /** Ce que dit le bouton, et ce que dit la barre après l'envoi. */
  thanks: string;
  /** Le message de qui n'a rien écrit ; {demo} : le métier qu'on regardait. */
  message: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const fingers = matchMedia("(pointer: coarse)");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Bar {
  /** Le visiteur écrit : ce qu'il a écrit jusque-là. */
  heard: (text: string) => void = () => {};
  private box = $("bar");
  private field = $<HTMLTextAreaElement>("idea");
  private ask = $("ask");
  private line = $("tell");
  private said = $("said");
  private ways = $("ways");
  private chat = $<HTMLAnchorElement>("chat");
  private mail = $<HTMLAnchorElement>("mail");
  private address = this.mail.querySelector("span")!;
  private written = this.address.textContent;
  private demo = "";
  private since = 0;
  /** La dernière fois qu'il y a touché. */
  private wrote = -Infinity;
  private telling = 0;
  private timer = 0;

  constructor(private talk: Talk) {
    const { box, field, ask, ways } = this;
    field.addEventListener("focus", () => (this.hush(), (this.wrote = performance.now()), box.classList.add("on"), this.size()));
    field.addEventListener("blur", () => {
      box.classList.remove("on");
      this.size();
      // Le clavier s'en va : Safari laisse parfois la page un peu plus haut.
      window.setTimeout(() => document.activeElement === field || scrollTo(0, 0), 60);
    });
    let pause = 0;
    field.addEventListener("input", () => {
      this.wrote = performance.now();
      this.size();
      clearTimeout(pause);
      pause = window.setTimeout(() => this.heard(field.value), 320);
    });
    field.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      if (!field.value.trim()) return;
      this.open();
      box.classList.toggle("hand", fingers.matches);
    });
    ask.addEventListener("click", (e) => {
      this.open();
      // Le contour du choix ne se montre qu'à un vrai clavier : Safari le dessinerait aussi après un clic.
      box.classList.toggle("hand", e.detail > 0 || fingers.matches);
    });
    document.addEventListener("pointerdown", (e) => box.contains(e.target as Node) || this.close());
    box.addEventListener("keydown", (e) => {
      if (e.key === "Tab") box.classList.remove("hand");
      if (e.key !== "Escape") return;
      if (this.opened) (this.close(), field.focus({ preventScroll: true }));
      else field.blur();
    });
    // Un double toucher sur le bouton ne choisit pas à la place du visiteur.
    ways.addEventListener("click", (e) => performance.now() - this.since < 350 && (e.preventDefault(), e.stopImmediatePropagation()), true);
    this.chat.addEventListener("click", () => this.sent());
    this.mail.addEventListener("click", () => {
      if (!matchMedia("(pointer: fine)").matches) return this.sent();
      // Sur un ordinateur sans messagerie, rien ne s'ouvre : on montre l'adresse.
      window.setTimeout(() => {
        if (!document.hasFocus()) return this.sent();
        this.address.textContent = this.mail.pathname;
        box.classList.add("told");
      }, 900);
    });
    document.addEventListener("visibilitychange", () => this.timer && this.rest());
    // À l'arrivée, elle est déjà fermée : rien ne bouge.
    box.classList.add("still");
    this.close();
    this.measure();
    void box.offsetWidth;
    box.classList.remove("still");
    void document.fonts?.ready.then(() => this.measure());
    addEventListener("resize", () => this.measure());
  }

  get opened() {
    return this.box.classList.contains("open");
  }
  /** Le clavier est là. */
  get writing() {
    return document.activeElement === this.field;
  }
  /** Le visiteur est en train d'écrire, ou de choisir : on ne lui change pas la démo sous les yeux. S'il s'arrête, on continue. */
  get taken() {
    return this.box.matches(".open, .sent") || (this.writing && performance.now() - this.wrote < 9000);
  }
  /** La largeur du bouton : entier, et replié sur son premier mot. */
  private measure() {
    const [icon, label] = [this.ask.querySelector<SVGElement>(".call")!, this.ask.querySelector("span")!];
    const { marginRight, width } = getComputedStyle(icon);
    const pad = parseFloat(getComputedStyle(this.ask).getPropertyValue("--pad"));
    const pill = parseFloat(width) + parseFloat(marginRight) + label.offsetWidth + 2 * pad;
    this.box.style.setProperty("--pill", `${Math.ceil(pill)}px`);
    this.box.style.setProperty("--short", `${Math.ceil(pill - label.querySelector("b")!.offsetWidth)}px`);
  }
  /** Tant qu'on y écrit, la barre grandit avec la phrase, vers le haut ; ensuite, elle redevient une ligne. */
  private size() {
    const { field, box } = this;
    box.classList.toggle("full", !!field.value.trim());
    box.classList.remove("tall");
    field.style.height = "";
    if (!this.writing) return void field.scrollTo(0, 0);
    if (field.scrollHeight > field.clientHeight + 4) box.classList.add("tall");
    field.style.height = `${Math.min(field.scrollHeight, 132)}px`;
  }

  /** L'exemple : une idée s'écrit toute seule, puis s'envoie. `quick` : le visiteur est pressé. */
  async tell(idea: string, quick: () => boolean) {
    // Ce qu'il a commencé à écrire reste là.
    if (this.taken || this.writing || this.field.value.trim() || calm.matches) return;
    // À l'arrivée, elle est déjà en train d'écrire : rien ne se resserre sous les yeux.
    const first = !document.documentElement.classList.contains("ready");
    const mine = ++this.telling;
    const { box, line } = this;
    clearTimeout(this.timer);
    this.timer = 0;
    line.className = "";
    line.textContent = "";
    box.classList.toggle("still", first);
    box.classList.add("telling");
    if (first) window.setTimeout(() => box.classList.remove("still"), 60);
    const over = () => mine !== this.telling || quick();
    // Le bouton se resserre d'abord : la phrase a toute la place.
    if (!first && !quick()) await wait(240);
    let seed = idea.length * 7919;
    for (const c of idea) {
      if (over()) break;
      line.textContent += c;
      // Trop long pour la barre : on suit le curseur.
      line.scrollLeft = line.scrollWidth;
      seed = (seed * 16807) % 2147483647;
      await wait(22 + (seed % 34) + (c === " " ? 18 : 0));
    }
    if (mine !== this.telling) return;
    line.textContent = idea;
    if (!quick()) await wait(300);
    if (mine !== this.telling) return;
    box.classList.add("go");
    window.setTimeout(() => box.classList.remove("go"), 700);
    if (!quick()) await wait(170);
  }
  /** L'exemple est fini : à vous. */
  hush() {
    this.telling++;
    this.box.classList.remove("telling", "sent");
  }

  /** La démo qu'on regarde : le message en parle. */
  about(demo: string) {
    this.demo = demo;
  }
  /** On envoie : ce qu'on a écrit s'envole, et la barre se partage en deux. */
  open() {
    if (this.opened) return;
    const { box, field, said, ways } = this;
    const text = field.value.trim();
    const message = encodeURIComponent(text || this.talk.message.replace("{demo}", this.demo));
    for (const a of [this.chat, this.mail]) a.href = a.href.replace(/(text|body)=.*$/, (_, key: string) => `${key}=${message}`);
    this.hush();
    this.address.textContent = this.written;
    this.since = performance.now();
    said.textContent = text;
    said.hidden = !text;
    box.classList.remove("told", "on");
    box.classList.add("open");
    document.documentElement.classList.toggle("talking", !!text);
    ways.inert = false;
    field.blur();
    this.chat.parentElement!.querySelector("a")!.focus({ preventScroll: true });
  }
  close() {
    this.box.classList.remove("open", "told");
    document.documentElement.classList.remove("talking");
    this.ways.inert = true;
  }
  /** C'est parti : la barre se referme et le dit. Elle redevient elle-même un peu après le retour du visiteur. */
  private sent() {
    const { box, field, line } = this;
    this.said.classList.add("gone");
    window.setTimeout(() => this.said.classList.remove("gone"), 600);
    this.close();
    field.value = "";
    this.size();
    this.telling++;
    line.className = "thanks";
    line.textContent = this.talk.thanks;
    box.classList.add("telling", "sent");
    this.rest();
  }
  private rest() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.hush(), (this.timer = 0)), 6000);
  }
}
