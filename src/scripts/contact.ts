/**
 * Le contact : un seul bouton, qui se partage en deux quand on le touche, WhatsApp ou e-mail. Le message est déjà commencé, et
 * parle de la démo qu'on regardait. Rien ne part d'ici : l'application choisie s'ouvre, on finit d'écrire, on envoie.
 */
interface Talk {
  ask: string;
  thanks: string;
  message: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function contact(talk: Talk) {
  const box = $("contact");
  const ask = $("ask");
  const label = ask.querySelector("span")!;
  const [chat, mail] = [$<HTMLAnchorElement>("chat"), $<HTMLAnchorElement>("mail")];
  const name = mail.querySelector("span")!;
  const written = name.textContent;
  let since = 0;
  let timer = 0;

  function open(on: boolean) {
    if (on) [since, name.textContent] = [performance.now(), written];
    box.classList.remove("told");
    box.classList.toggle("open", on);
    ask.setAttribute("aria-expanded", String(on));
  }
  function say(text: string) {
    if (label.textContent === text) return;
    label.textContent = text;
    box.classList.toggle("sent", text !== talk.ask);
    if (!calm.matches) label.animate([{ opacity: 0, transform: "translateY(9px)" }, {}], { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }
  /** C'est parti : le bouton se referme et le dit. Il redevient lui-même un peu après le retour du visiteur. */
  function sent() {
    open(false);
    say(talk.thanks);
    rest();
  }
  function rest() {
    clearTimeout(timer);
    timer = window.setTimeout(() => (say(talk.ask), (timer = 0)), 6000);
  }
  document.addEventListener("visibilitychange", () => timer && rest());

  ask.addEventListener("click", (e) => {
    open(true);
    // Le contour du choix ne se montre qu'au clavier : Safari le dessinerait aussi après un clic.
    box.classList.toggle("hand", e.detail > 0);
    box.querySelector("a")!.focus({ preventScroll: true });
  });
  document.addEventListener("pointerdown", (e) => box.contains(e.target as Node) || open(false));
  box.addEventListener("keydown", (e) => {
    box.classList.remove("hand");
    if (e.key !== "Escape" || !box.classList.contains("open")) return;
    open(false);
    ask.focus({ preventScroll: true });
  });
  // Un double toucher sur le bouton ne choisit pas à la place du visiteur.
  box.addEventListener("click", (e) => (e.target as Element).closest("a") && performance.now() - since < 350 && (e.preventDefault(), e.stopImmediatePropagation()), true);
  chat.addEventListener("click", sent);
  mail.addEventListener("click", () => {
    if (!matchMedia("(pointer: fine)").matches) return sent();
    // Sur un ordinateur sans messagerie, rien ne s'ouvre : on montre l'adresse.
    window.setTimeout(() => {
      if (!document.hasFocus()) return sent();
      name.textContent = mail.pathname;
      box.classList.add("told");
    }, 900);
  });
  // À l'arrivée, il est déjà fermé : rien ne bouge.
  box.classList.add("still");
  open(false);
  void box.offsetWidth;
  box.classList.remove("still");

  return {
    /** La démo qu'on regarde : le message en parle, et le bouton se signale, une fois. */
    about(demo: string) {
      for (const a of [chat, mail]) a.href = a.href.replace(/(text|body)=.*$/, (_, field: string) => `${field}=${encodeURIComponent(talk.message.replace("{demo}", demo))}`);
      box.classList.remove("call");
      void box.offsetWidth;
      box.classList.add("call");
    },
  };
}
