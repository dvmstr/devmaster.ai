/**
 * Exécuté dans la page d'une démo : ce qui y est écrit et où, ce qui y est coloré, comment c'est aligné, ce qu'on peut
 * toucher. Des mots et des rectangles, rien d'autre : c'est tout ce que le site saura de la démo, avec sa photo.
 */
export function survey(high) {
  const W = innerWidth;
  const H = innerHeight;
  const n = (v) => Math.round(v * 10) / 10;
  const style = new Map();
  const css = (e) => style.get(e) ?? (style.set(e, getComputedStyle(e)), style.get(e));
  const seen = (e) => css(e).visibility !== "hidden" && css(e).display !== "none" && +css(e).opacity > 0.05;

  // Les couleurs, quelle que soit leur écriture (oklch, color-mix…).
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const known = new Map();
  const color = (c) => {
    if (known.has(c)) return known.get(c);
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = c;
    ink.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
    known.set(c, [r, g, b, a / 255]);
    return known.get(c);
  };

  /** Le rectangle qu'on voit vraiment : coupé par ce qui défile autour, et par le bas de la photo. */
  const visible = (e, r) => {
    let [x, y, X, Y] = [r.left, r.top, r.right, r.bottom];
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      if (css(p).overflowX !== "visible" || css(p).overflowY !== "visible") {
        const b = p.getBoundingClientRect();
        [x, y, X, Y] = [Math.max(x, b.left), Math.max(y, b.top), Math.min(X, b.right), Math.min(Y, b.bottom)];
      }
      if (css(p).position === "fixed") break;
    }
    [x, y, X, Y] = [Math.max(x, 0), Math.max(y, 0), Math.min(X, W), Math.min(Y, high)];
    return X - x > 1 && Y - y > 1 ? { x: n(x), y: n(y), w: n(X - x), h: n(Y - y) } : undefined;
  };
  /** Rien n'est posé dessus (on ne peut le savoir que dans l'écran). */
  const clear = (e, r) => {
    // Ce que la souris traverse n'est pas caché pour autant.
    if (css(e).pointerEvents === "none") return true;
    const [x, y] = [r.x + Math.min(r.w / 2, 20), r.y + r.h / 2];
    if (y >= H) return true;
    const top = document.elementFromPoint(x, y);
    if (!top || top === e || e.contains(top) || top.contains(e)) return true;
    // Un lien étendu à toute sa ligne (par un ::after transparent) ne cache rien : on le touche là où il n'est pas dessiné.
    const box = top.getBoundingClientRect();
    const beyond = x < box.left || x > box.right || y < box.top || y > box.bottom;
    return beyond && ["::before", "::after"].every((part) => color(getComputedStyle(top, part).backgroundColor)[3] < 0.1);
  };
  /** Ce qui est accroché à l'écran : une barre d'onglets, un bouton flottant. Une fenêtre, un grand panneau n'en sont pas. */
  const pinned = (e) => {
    for (let p = e; p; p = p.parentElement)
      if (css(p).position === "fixed") {
        const b = p.getBoundingClientRect();
        return b.width * b.height < W * H * 0.6 && b.height < H * 0.5 ? p : undefined;
      }
  };
  /** Ceux qui se ressemblent : même balise, mêmes classes. */
  const all = [...document.querySelectorAll("body *")];
  const same = new Map();
  const family = (e) => `${e.tagName} ${e.getAttribute("class") ?? ""}`;
  for (const e of all) same.set(family(e), (same.get(family(e)) ?? 0) + 1);

  /** Combien de choses différentes un élément dit. */
  const says = (e) => [...e.querySelectorAll("*")].filter((c) => [...c.childNodes].some((t) => t.nodeType === 3 && t.nodeValue.trim())).length;

  // Les mots. `kind` : 0 une donnée, 1 un menu ou l'en-tête, 2 un bouton, 3 quelque chose d'accroché à l'écran.
  const words = [];
  /** Le paragraphe où un texte est écrit. */
  const paragraph = (e) => (css(e).display === "inline" && e.parentElement ? paragraph(e.parentElement) : e);
  let last;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode()); ) {
    const text = t.nodeValue.replace(/\s+/g, " ").trim();
    const e = t.parentElement;
    // Un blanc tout seul, entre deux morceaux d'une phrase.
    if (!text && last) last.space = true;
    if (!text || !e || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA)$/.test(e.tagName) || !seen(e)) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    const r = visible(e, range.getBoundingClientRect());
    if (!r || r.h < 5 || r.w < 3 || !clear(e, r)) continue;
    // Une ligne qu'on peut toucher est un bouton, mais ce qu'elle dit est une donnée : il y en a toute une série, ou elle dit
    // plusieurs choses (un nom, un prix).
    const button = e.closest("button, [role=button], label:has([type=radio], [type=checkbox])");
    const row = button && button.getBoundingClientRect().width > W * 0.3 && (same.get(family(button)) >= 4 || says(button) >= 3);
    const kind = pinned(e) ? 3 : e.closest("nav, aside, footer, select, [role=navigation], [role=tablist], [role=toolbar]") || (e.closest("header") && !e.closest("main, article, section")) ? 1 : button && !row ? 2 : 0;
    // « J- » et « 304 », un lien ou un gras au milieu d'une phrase : la page les écrit en morceaux, on les lit d'une traite.
    const block = paragraph(e);
    const space = /\s$/.test(t.nodeValue);
    if (last?.block === block) {
      const w = last.word;
      const [X, Y] = [Math.max(w[1] + w[3], r.x + r.w), Math.max(w[2] + w[4], r.y + r.h)];
      // Un écart à l'œil vaut une espace : « 465 € » et « TTC ».
      const apart = r.x - last.end > 0.15 * w[5] || r.y > last.low - 3;
      w[0] = `${w[0]}${last.space || apart || /^\s/.test(t.nodeValue) ? " " : ""}${text}`.slice(0, 90);
      [w[1], w[2]] = [Math.min(w[1], r.x), Math.min(w[2], r.y)];
      [w[3], w[4]] = [n(X - w[1]), n(Y - w[2])];
      Object.assign(last, { space, end: r.x + r.w, low: r.y + r.h });
      continue;
    }
    const word = [text.slice(0, 90), r.x, r.y, r.w, r.h, n(parseFloat(css(e).fontSize)), +css(e).fontWeight >= 600 ? 1 : 0, kind];
    words.push(word);
    last = { block, word, space, end: r.x + r.w, low: r.y + r.h };
  }

  // Ce qui est écrit dans un champ est une donnée aussi.
  for (const e of document.querySelectorAll("input:not([type=hidden], [type=password], [type=checkbox], [type=radio], [type=file], [type=range]), textarea")) {
    const text = (e.type === "date" && e.value ? new Date(`${e.value}T12:00`).toLocaleDateString(navigator.language) : e.value)?.replace(/\s+/g, " ").trim();
    const r = text && seen(e) && visible(e, e.getBoundingClientRect());
    if (r && clear(e, r)) words.push([text.slice(0, 90), n(r.x + 10), r.y, n(Math.min(r.w - 12, text.length * 8)), r.h, n(parseFloat(css(e).fontSize)), 0, pinned(e) ? 3 : 0]);
  }

  // Les pastilles, les barres, les tables rondes d'un plan de salle : ce qui a une couleur à soi, ou, en série, un fond ou un
  // contour qui se détache. Dans un Excel, on colorie les cases pour bien moins que ça.
  const blocks = [];
  const behind = (e) => {
    for (let p = e.parentElement; p; p = p.parentElement) {
      const c = color(css(p).backgroundColor);
      if (c[3] > 0.6) return c;
    }
    return [255, 255, 255, 1];
  };
  for (const e of all) {
    if (!seen(e)) continue;
    const c = color(css(e).backgroundColor);
    const [max, min] = [Math.max(...c.slice(0, 3)), Math.min(...c.slice(0, 3))];
    const edge = parseFloat(css(e).borderTopWidth) >= 1 && parseFloat(css(e).borderTopLeftRadius) >= 6 && color(css(e).borderTopColor)[3] > 0.1;
    if (c[3] < 0.35 && !edge) continue;
    const box = visible(e, e.getBoundingClientRect());
    if (!box || box.w < 18 || box.h < 10 || box.w * box.h > W * H * 0.3) continue;
    const vivid = c[3] >= 0.35 && max >= 60 && (max - min) / max >= 0.25;
    const stands = () => edge || Math.max(...behind(e).slice(0, 3).map((v, i) => Math.abs(v - c[i]))) >= 7;
    // Une case de tableau n'est pas une pastille : elle touche ses voisines.
    const bar = () => css(e).display !== "table-cell" && box.h >= 13 && box.w > 26 && (box.h <= 66 || box.w * box.h < 14000) && (same.get(family(e)) >= 4 || (edge && box.w * box.h < 14000)) && e.innerText?.trim().length > 1 && stands();
    if (!(vivid || bar()) || pinned(e) || e.closest("nav, header, [role=tablist]") || !clear(e, box)) continue;
    blocks.push([box.x, box.y, box.w, box.h, ...c.slice(0, 3)]);
  }

  // Les alignements : des frères côte à côte font des colonnes ; l'un sous l'autre, des lignes.
  const cols = [];
  const rows = [];
  for (const e of document.querySelectorAll("body *")) {
    if (e.children.length < 3 || e.closest("nav, header, aside, footer, [role=tablist], svg") || !seen(e)) continue;
    const frame = visible(e, e.getBoundingClientRect());
    if (!frame) continue;
    const kids = [...e.children].map((k) => k.getBoundingClientRect()).filter((r) => r.width > 16 && r.height > 8 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < high);
    if (kids.length < 3) continue;
    const [a, z] = [kids[0], kids.at(-1)];
    if (kids.every((r, i) => Math.abs(r.top - a.top) < 3 && (!i || r.left >= kids[i - 1].right - 2))) cols.push([frame.y, frame.h, ...kids.map((r) => n(r.left)), n(z.right)]);
    if (kids.every((r, i) => Math.abs(r.left - a.left) < 3 && (!i || r.top >= kids[i - 1].bottom - 2))) rows.push([frame.x, frame.w, ...kids.map((r) => n(r.top)), n(z.bottom)]);
  }

  // Ce qu'on peut toucher.
  const links = [];
  for (const e of document.querySelectorAll("a[href], button, [role=button], [role=tab]")) {
    if (!seen(e)) continue;
    const r = visible(e, e.getBoundingClientRect());
    if (!r || r.w < 14 || r.h < 12 || !clear(e, r)) continue;
    links.push({ ...r, text: (e.innerText || e.ariaLabel || "").replace(/\s+/g, " ").trim().slice(0, 60), href: e.href || "", pinned: !!pinned(e) });
  }

  // Le menu de l'appli : les onglets du tableur. Sans le nombre qui attend à côté de chacun, ni le logo (la même adresse que
  // l'accueil, qui le remplace).
  const menu = new Map();
  for (const e of document.querySelectorAll("nav a, nav button, aside a, [role=navigation] a, [role=tablist] [role=tab]")) {
    const text = e.innerText.replace(/\s+/g, " ").replace(/\s*\d+\+?$/, "").trim();
    if (seen(e) && e.checkVisibility() && /\p{L}{2}/u.test(text) && text.length < 26) menu.set(e.href ?? text, text);
  }
  const tabs = [...new Set(menu.values())].slice(0, 8);

  // Une grande image qui n'est pas arrivée laisse un trou dans l'image.
  const missing = [...document.images].some((i) => i.complete && !i.naturalWidth && i.currentSrc && seen(i) && i.width > 60 && i.height > 60 && visible(i, i.getBoundingClientRect()));
  const heading = [...document.querySelectorAll("h1, h2")].find((e) => seen(e) && e.getBoundingClientRect().width)?.innerText;
  return { title: (heading || document.title).replace(/\s+/g, " ").trim(), headed: !!heading, missing, words, blocks, cols, rows, links, tabs };
}
