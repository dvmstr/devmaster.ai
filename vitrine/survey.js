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
    const [x, y] = [r.x + Math.min(r.w / 2, 20), r.y + r.h / 2];
    if (y >= H) return true;
    const top = document.elementFromPoint(x, y);
    return !top || top === e || e.contains(top) || top.contains(e);
  };
  /** Ce qui est accroché à l'écran : une barre d'onglets, un bouton flottant. Une fenêtre qui prend tout n'en est pas. */
  const pinned = (e) => {
    for (let p = e; p; p = p.parentElement)
      if (css(p).position === "fixed") {
        const b = p.getBoundingClientRect();
        return b.width * b.height < W * H * 0.6 ? p : undefined;
      }
  };

  // Les mots. `kind` : 0 une donnée, 1 un menu ou l'en-tête, 2 un bouton, 3 quelque chose d'accroché à l'écran.
  const words = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode()); ) {
    const text = t.nodeValue.replace(/\s+/g, " ").trim();
    const e = t.parentElement;
    if (!text || !e || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA)$/.test(e.tagName) || !seen(e)) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    const r = visible(e, range.getBoundingClientRect());
    if (!r || r.h < 5 || r.w < 3 || !clear(e, r)) continue;
    const kind = pinned(e) ? 3 : e.closest("nav, aside, footer, select, [role=navigation], [role=tablist], [role=toolbar]") || (e.closest("header") && !e.closest("main, article, section")) ? 1 : e.closest("button, label, [role=button]") ? 2 : 0;
    words.push([text.slice(0, 90), r.x, r.y, r.w, r.h, n(parseFloat(css(e).fontSize)), +css(e).fontWeight >= 600 ? 1 : 0, kind]);
  }

  // Les pastilles et les barres de couleur.
  const blocks = [];
  for (const e of document.querySelectorAll("body *")) {
    if (!seen(e)) continue;
    const [r, g, b, a] = color(css(e).backgroundColor);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    if (a < 0.35 || max < 60 || (max - min) / max < 0.25) continue;
    const box = visible(e, e.getBoundingClientRect());
    if (!box || box.w < 18 || box.h < 10 || box.w * box.h > W * H * 0.3 || pinned(e) || e.closest("nav, header, [role=tablist]") || !clear(e, box)) continue;
    blocks.push([box.x, box.y, box.w, box.h, r, g, b]);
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

  const title = [...document.querySelectorAll("h1, h2")].find((e) => seen(e) && e.getBoundingClientRect().width)?.innerText || document.title;
  return { title: title.replace(/\s+/g, " ").trim(), words, blocks, cols, rows, links };
}
