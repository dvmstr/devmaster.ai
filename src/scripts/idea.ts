/**
 * La bulle du bas : une idée déjà commencée, qui parle de ce qu'on a sous les yeux et s'écrit toute seule. On la garde ou on
 * tape la sienne, et la flèche l'envoie. Rien ne part d'ici : elle ouvre WhatsApp (ou l'e-mail), le message déjà prêt.
 */
interface Talk {
  hello: string;
  tried: string;
  thanks: string;
  lines: Record<string, string>;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function idea(talk: Talk) {
  const bubble = $("idea");
  const input = $<HTMLInputElement>("say");
  const ghost = $("ghost").firstElementChild!;
  /** Les adresses attendent la fin du message. */
  const links = [$<HTMLAnchorElement>("send"), $<HTMLAnchorElement>("mail")].map((a) => [a, a.href.slice(0, a.href.search(/(text|body)=/)) + (/(text|body)=/.exec(a.href)?.[0] ?? "")] as const);
  let line = "";
  let hello = talk.hello;
  let timer = 0;

  /** Ce qui partira : son texte, ou l'idée proposée. */
  const ready = () => {
    const text = hello + (input.value.trim() || line);
    for (const [a, start] of links) a.href = start + encodeURIComponent(text);
    bubble.classList.toggle("mine", !!input.value.trim());
  };
  /** Écrit l'idée, lettre à lettre. */
  function write(text: string, then?: () => void) {
    clearTimeout(timer);
    if (calm.matches) return void ((ghost.textContent = text), then?.());
    // On efface d'abord, vite, puis on tape, à un rythme de personne.
    const step = () => {
      const now = ghost.textContent!;
      if (now !== text && !text.startsWith(now)) ghost.textContent = now.slice(0, -3);
      else if (now === text) return then?.();
      else ghost.textContent = text.slice(0, now.length + 1);
      timer = window.setTimeout(step, text.startsWith(now) ? 24 + Math.random() * 38 : 9);
    };
    step();
  }
  /** Une nouvelle mini-appli : une nouvelle idée. S'il a écrit la sienne, on n'y touche pas. */
  function propose(key: string) {
    hello = key === "yours" ? talk.tried : talk.hello;
    line = talk.lines[key]!;
    ready();
    if (!input.value.trim())
      write(line, () => {
        bubble.classList.remove("call");
        void bubble.offsetWidth;
        bubble.classList.add("call");
      });
  }

  // On touche la bulle : l'idée proposée devient la sienne, prête à être remplacée.
  input.addEventListener("focus", () => {
    if (input.value) return;
    clearTimeout(timer);
    input.value = line;
    input.select();
    ready();
  });
  input.addEventListener("blur", () => {
    if (input.value.trim() && input.value !== line) return;
    input.value = "";
    ghost.textContent = line;
    ready();
  });
  input.addEventListener("input", ready);
  input.addEventListener("keydown", (e) => e.key === "Enter" && !e.isComposing && $("send").click());
  // Envoyé : la phrase s'envole, et la bulle remercie.
  for (const [a] of links)
    a.addEventListener("click", () => {
      const text = input.value.trim() || line;
      input.value = "";
      input.blur();
      ghost.textContent = text;
      if (!calm.matches) $("ghost").animate([{}, { opacity: 0, transform: "translateY(-26px) scale(0.96)" }], { duration: 320, easing: "cubic-bezier(0.4, 0, 0.8, 0.4)" });
      window.setTimeout(() => {
        ghost.textContent = "";
        write(talk.thanks, () => (timer = window.setTimeout(() => write(line), 5000)));
      }, 330);
    });
  return { propose };
}
