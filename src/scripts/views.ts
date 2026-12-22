/** L'application qu'on fait avec le fichier du visiteur : une liste (recherche, filtres, fiches), ou un planning. */
import type { Liste, Planning } from "./comprendre";

export interface Words {
  search: string;
  all: string;
  none: string;
  back: string;
  done: string;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};
/** Sans accents ni majuscules. */
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// ---------- Allumé ou éteint ----------

/**
 * Ce que dit un statut, et sa lumière : un problème (la seule teinte chaude), ce qui attend (blanc), ce qui est en cours
 * (cyan) ; on ne sait pas (rien) ; fini, ou sans suite (éteint). C'est aussi l'ordre des filtres : ce qui compte d'abord.
 */
const SENSES = ["bad", "todo", "doing", "", "done", "gone"] as const;
type Sense = (typeof SENSES)[number];
/** Dans les trois langues du site. L'ordre compte : « impayé » avant « payé », « à livrer » avant « livré ». */
const MEANING: [RegExp, Sense][] = [
  [/annul|refus|perdu|abandon|sans suite|cancel|reject|declin|lost|取消|拒绝/i, "gone"],
  [/retard|impay|urgent|bloqu|rupture|litige|\bko\b|late|overdue|unpaid|逾期|缺货/i, "bad"],
  [/^[àa] |^(non|pas|not|to) |attente|relanc|devis|brouillon|partiel|suspend|pause|wait|pending|to ?do|draft|hold|待|未/i, "todo"],
  [/livr|termin|pay[ée]|r[ée]gl[ée]|fini|\bok\b|fait|valid|sign[ée]|accept|embauch|gagn|sold[ée]|clos|^oui$|done|paid|deliver|won|hired|approv|complete|^yes$|完成|已|是$/i, "done"],
  [/cours|prépa|planif|expédi|envoy|confirm|entretien|actif|active|progress|ship|sent|open|interview|进行|处理/i, "doing"],
];
/** Un mot inconnu, mais une case de couleur : le code que tout le monde emploie, rouge, orange, vert, bleu. */
const shade = (hex = ""): Sense => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (!(max - min >= 0.12)) return "";
  const h = 60 * (max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4);
  return h < 18 || h > 335 ? "bad" : h < 70 ? "todo" : h < 165 ? "done" : h < 250 ? "doing" : "";
};
const sense = (nom: string, fond?: string): Sense => MEANING.find(([re]) => re.test(nom))?.[1] ?? shade(fond);
/** Ce qui veut dire non dans une colonne « oui / non » : le mot, un zéro, un tiret, rien. */
const NO = /^(|n|no|non|faux|false|0|-|–|—|否|不|无)$/i;
/** Une absence : pas une affectation. */
const AWAY = /^(cp|cong[ée]s?|rtt|abs(ent)?|maladie|repos|off|f[ée]ri[ée]|holiday|leave|sick|休.*|假)$/i;

// ---------- La liste ----------

export function list(data: Liste, words: Words, lang: string, toast: (t: string) => void) {
  const { colonnes: cols, fiches: rows } = data;
  const el = make("div", "list");
  const text = (i: number, c?: number) => (c === undefined ? "" : (rows[i]!.champs[c]?.t ?? ""));
  const status = data.statut;
  const column = status === undefined ? undefined : cols[status]!;
  const yesNo = column?.genre === "oui-non";
  /** Les statuts possibles, et leur sens, ce qui compte d'abord. Une colonne « oui / non » n'en a qu'un : « Payé ». */
  const values = !column ? [] : yesNo ? [{ nom: column.nom }] : (column.valeurs ?? []);
  const senses = new Map(
    values
      .map((v): [string, Sense] => [v.nom, yesNo ? sense(v.nom) || "doing" : sense(v.nom, "fond" in v ? v.fond : undefined)])
      .sort((a, b) => SENSES.indexOf(a[1]) - SENSES.indexOf(b[1])),
  );
  /** Pas encore payé : ça attend. Pas urgent : rien à dire. Pas actif : éteint. */
  const no: Sense = !yesNo ? "" : { done: "todo", gone: "", bad: "", todo: "done", doing: "done", "": "" }[senses.get(column!.nom)!] as Sense;
  /** Le statut de chaque fiche, que le visiteur peut changer. */
  const state = rows.map((f) => {
    const t = status === undefined ? "" : (f.champs[status]?.t ?? "");
    return yesNo ? (NO.test(t) ? "" : column!.nom) : (values.find((v) => plain(v.nom) === plain(t))?.nom ?? t);
  });
  /** Le total de ce qu'on voit, sans ce qui est annulé ou perdu, sauf si c'est justement ce qu'on regarde. */
  const sum = (ids: number[]) => ids.reduce((n, i) => n + (!only && senses.get(state[i]!) === "gone" ? 0 : (rows[i]!.champs[data.montant!]?.n ?? 0)), 0);
  /** Le total s'écrit comme les montants du fichier : « 1 250 € », « £1,250 ». */
  const sample = rows.map((_, i) => text(i, data.montant)).join("\n");
  const sign = /[€$£¥]/.exec(sample)?.[0] ?? "";
  const money = (n: number) => {
    const t = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(n);
    return /^[€$£¥]/m.test(sample) ? sign + t : t + (sign && `\u202f${sign}`);
  };

  // En haut : le nom, le total, la recherche, les filtres.
  const top = make("div", "top");
  const name = make("h2", "", data.nom);
  const total = make("span", "sum");
  const find = make("input");
  Object.assign(find, { type: "search", placeholder: words.search, autocomplete: "off" });
  find.setAttribute("aria-label", words.search);
  const tabs = make("div", "tabs");
  top.append(name, total, find, tabs);
  const body = make("ul", "rows");
  const card = make("div", "card");
  card.inert = true;
  el.append(top, body, card);

  let only = "";
  let shown: number[] = [];
  let drawn = 0;

  function row(i: number) {
    const li = make("li");
    const s = state[i] ? (senses.get(state[i]!) ?? "") : no;
    // Ce qui est fini s'éteint, sauf quand c'est ce qu'on cherche.
    li.dataset.s = s;
    if (only) li.classList.add("lit");
    const b = make("button");
    b.type = "button";
    const cell = (cls: string, t: string) => b.append(make("span", cls, t));
    cell("t", text(i, data.titre));
    cell("v", text(i, data.montant ?? data.date));
    cell("s", text(i, data.sousTitre ?? data.personne ?? (data.montant === undefined ? undefined : data.date)));
    cell("g", state[i]!);
    b.addEventListener("click", () => open(i));
    li.append(b);
    return li;
  }
  /** Cinquante fiches à la fois : un fichier de deux mille lignes reste léger. */
  function more() {
    const next = shown.slice(drawn, drawn + 50);
    for (const i of next) (body.append(row(i)), drawn++);
  }
  body.addEventListener("scroll", () => body.scrollTop + body.clientHeight > body.scrollHeight - 400 && more(), { passive: true });

  const haystack = rows.map((f) => plain(f.champs.map((c) => c?.t ?? "").join("\n")));
  function refresh() {
    const q = plain(find.value);
    const found = rows.map((_, i) => i).filter((i) => !q || haystack[i]!.includes(q));
    shown = only ? found.filter((i) => state[i] === only) : found;
    total.textContent = data.montant === undefined ? String(shown.length) : money(sum(shown));
    body.textContent = "";
    drawn = 0;
    if (shown.length) more();
    else body.append(make("li", "none", words.none));
    body.scrollTop = 0;
    tabs.textContent = "";
    for (const v of senses.size ? ["", ...senses.keys()] : []) {
      const n = v ? found.filter((i) => state[i] === v).length : found.length;
      if (v && !n && v !== only) continue;
      const b = make("button", "", v || words.all);
      b.type = "button";
      b.dataset.s = v && senses.get(v)!;
      b.append(make("i", "", String(n)));
      b.setAttribute("aria-pressed", String(v === only));
      b.addEventListener("click", () => ((only = v), refresh()));
      tabs.append(b);
    }
  }
  find.addEventListener("input", refresh);

  // Une fiche : tout ce que disait la ligne, et son statut, qu'on change d'un doigt.
  function open(i: number) {
    card.textContent = "";
    const back = make("button", "back", words.back);
    back.type = "button";
    back.addEventListener("click", close);
    const dl = make("dl");
    cols.forEach((col, c) => {
      if (c === data.titre || c === status || !text(i, c)) return;
      dl.append(make("dt", "", col.nom), make("dd", "", text(i, c)));
    });
    card.append(back, make("h3", "", text(i, data.titre) || data.nom));
    if (senses.size) {
      const pick = make("div", "pick");
      for (const [v, s] of senses) {
        const b = make("button", "", v);
        b.type = "button";
        b.dataset.s = s;
        b.setAttribute("aria-pressed", String(v === state[i]));
        b.addEventListener("click", () => {
          state[i] = yesNo && state[i] === v ? "" : v;
          for (const o of pick.children) o.setAttribute("aria-pressed", String(o === b && !!state[i]));
          toast(words.done);
        });
        pick.append(b);
      }
      card.append(pick);
    }
    card.append(dl);
    card.scrollTop = 0;
    card.inert = false;
    top.inert = body.inert = true;
    el.classList.add("open");
    back.focus({ preventScroll: true });
  }
  function close() {
    const at = body.scrollTop;
    card.inert = true;
    top.inert = body.inert = false;
    el.classList.remove("open");
    refresh();
    while (body.scrollHeight < at + body.clientHeight && drawn < shown.length) more();
    body.scrollTop = at;
  }
  refresh();
  return el;
}

// ---------- Le planning ----------

/** « Lundi » → « lun. », comme sur l'accueil. Une semaine, un mois restent entiers. */
const short = (day: string) => (/^\p{Script=Latin}{4,}$/u.test(day) ? `${day.slice(0, 3)}${document.documentElement.lang === "fr" ? "." : ""}` : day);

export function board(data: Planning) {
  const el = make("div", "week mine");
  el.style.setProperty("--days", String(data.jours.length));
  el.style.setProperty("--rows", String(data.lignes.length));
  data.jours.forEach((d, j) => {
    const s = make("span", `day${d.aujourdhui ? " now" : ""}`, d.numero ? `${short(d.nom)} ` : d.nom);
    if (d.numero) s.append(make("b", "", d.numero));
    s.style.gridArea = `1 / ${j + 2}`;
    el.append(s);
  });
  const names: HTMLElement[] = [];
  /** Chaque affectation, et l'endroit dont elle parle. */
  const jobs = new Map<HTMLElement, string>();
  data.lignes.forEach((l, i) => {
    const who = make("span", "who", l.nom);
    who.style.gridArea = `${i + 2} / 1`;
    names.push(who);
    el.append(who);
    for (const b of l.blocs) {
      const job = make("button", "job");
      job.type = "button";
      job.append(make("span", "", b.nom));
      Object.assign(job.dataset, { r: i, c: b.debut, n: b.duree, k: AWAY.test(b.nom) ? "o" : "x" });
      job.style.gridArea = `${i + 2} / ${b.debut + 2} / auto / span ${b.duree}`;
      jobs.set(job, b.cle);
      el.append(job);
    }
  });
  /** L'endroit allumé. Rien au départ s'il n'y en a pas où l'on se croise : des chambres, des machines. */
  let lit: string | undefined;
  let chosen = false;
  /** Allume cet endroit, et ceux qui s'y trouvent, tant que leur lumière est à l'écran. */
  const light = () => {
    if (!el.clientWidth || !names.length) return;
    const aside = names[0]!.offsetWidth;
    const day = (el.scrollWidth - aside) / data.jours.length;
    const left = el.scrollWidth - el.clientWidth - el.scrollLeft;
    const [from, to] = [el.scrollLeft / day + 0.3, (el.scrollLeft + el.clientWidth - aside) / day - 0.3];
    /** Chaque endroit, et les lignes où on le voit. */
    const seen = new Map<string, Set<string>>();
    for (const [job, key] of jobs) {
      const [c, n] = [+job.dataset.c!, +job.dataset.n!];
      if (job.dataset.k !== "o" && c < to && c + n > from) seen.set(key, (seen.get(key) ?? new Set()).add(job.dataset.r!));
    }
    // La première fois, celui qui rassemble le plus de monde ; à égalité, celui qui prend le plus de temps.
    if (!chosen) {
      const time = (key: string) => data.cles.find((k) => k.cle === key)?.combien ?? 0;
      lit = [...seen.keys()].filter((key) => seen.get(key)!.size > 1).sort((a, b) => seen.get(b)!.size - seen.get(a)!.size || time(b) - time(a))[0];
      chosen = true;
    }
    for (const [job, key] of jobs) if (job.dataset.k !== "o") job.dataset.k = key === lit ? "h" : "x";
    names.forEach((who, r) => who.classList.toggle("on", !!lit && !!seen.get(lit)?.has(String(r))));
    el.classList.toggle("dark", !lit);
    el.classList.toggle("more", left > 4);
  };
  el.addEventListener("click", (e) => {
    const job = (e.target as Element).closest<HTMLElement>(".job");
    if (job && job.dataset.k !== "o") lit = jobs.get(job);
    light();
  });
  // Une affectation a changé de ligne, ou le planning a défilé : les prénoms suivent.
  for (const type of ["pointerup", "keydown", "scroll"]) el.addEventListener(type, light, { passive: true });
  // Dès qu'il est posé dans la page, puis quand l'écran tourne.
  new ResizeObserver(light).observe(el);
  return el;
}
