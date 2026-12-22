/*
 * L'heure du visiteur, posée avant le premier affichage : la lumière de la fenêtre sur le mur vide, ce que fait
 * Nathalie à cette heure-là, et ce que son logiciel vient de répondre. Script en ligne (voir lib/hour.ts), donc court
 * et sans dépendance. `showHour` sert aussi à presence.ts, quand le visiteur tire la lumière.
 *
 * Aucune image : la lumière est calculée point par point dans un petit canvas, que la page agrandit. Une lumière est
 * floue, elle n'a pas besoin de plus. Rien n'est redessiné tant que l'heure ne change pas.
 */
(() => {
  const { status, answers } = JSON.parse(document.getElementById("data").textContent);
  const $ = (id) => document.getElementById(id);
  const wall = $("wall");
  const title = document.querySelector(".first");
  const ask = document.querySelector(".ask");
  const theme = document.querySelector('meta[name="theme-color"]');
  const set = (name, value) => document.documentElement.style.setProperty(name, value);

  /*
   * Une journée, par la phase du soleil (-1 lever, 0 midi, 1 coucher ; au-delà, la lune) : le mur à l'ombre, la lumière
   * près de la fenêtre, puis au loin, et sa pénombre (en hauteurs du mur).
   */
  const DAY = [
    [-1.45, "7a859f", "a2aec8", "96a2be", 0.012],
    [-1.12, "8a8ea6", "8a8ea6", "8a8ea6", 0.02],
    [-0.98, "9d99a8", "f0c6ac", "e4a897", 0.018],
    [-0.84, "a6a4ae", "ffdeba", "ffc49e", 0.015],
    [-0.55, "a6b2c0", "fffaee", "fff0d8", 0.012],
    [0, "a8b5c4", "fffffa", "fcfaf0", 0.01],
    [0.45, "a8b2bf", "fffdf3", "fff6e0", 0.012],
    [0.72, "a3a6ae", "fcedca", "f6dfb4", 0.014],
    [0.9, "9d9ba0", "f3d3a0", "eac08e", 0.017],
    [1.0, "928f9b", "dcb193", "cc9d8b", 0.019],
    [1.12, "8a8ea6", "8a8ea6", "8a8ea6", 0.02],
    [1.45, "7a859f", "a2aec8", "96a2be", 0.012],
  ].map((key) => key.map((v) => (v.at ? [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) : v)));
  const between = (a, b, k) => (a.map ? a.map((v, i) => between(v, b[i], k)) : a + (b - a) * k);

  /** 0 avant le bord, 1 après, en douceur sur `soft`. */
  const edge = (t, soft) => {
    const k = t / soft / 2 + 0.5;
    return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  };

  /**
   * Son cactus, sur le rebord de la fenêtre : de combien un point est dans son ombre (en hauteurs de mur, x depuis le
   * pied, y vers le haut). Il se passe d'elle aussi.
   */
  const CACTUS = [
    [0, 0, 0.1, 0.264, 0.033],
    [-0.09, 0, 0.172, 0.172, 0.021],
    [-0.09, -0.09, 0.172, 0.24, 0.021],
    [0, 0.085, 0.15, 0.15, 0.019],
    [0.085, 0.085, 0.15, 0.196, 0.019],
  ];
  function cactus(x, y) {
    const wide = Math.abs(x);
    let inside = Math.max(Math.min(0.05 + 0.2 * y - wide, 0.112 - y), Math.min(0.086 - wide, y - 0.07, 0.112 - y));
    for (const [left, right, low, top, radius] of CACTUS) {
      const dx = x < left ? left - x : x > right ? x - right : 0;
      const dy = y < low ? low - y : y > top ? y - top : 0;
      inside = Math.max(inside, radius - Math.sqrt(dx * dx + dy * dy));
    }
    return inside;
  }

  /**
   * Le mur, en hauteurs de mur. `at` : où en est l'astre dans sa traversée, de -1.12 à 1.12. La tache de lumière va de
   * droite à gauche et s'arrête au-dessus des lettres, qu'elle ne touche jamais.
   */
  let painted = "";
  function paint(at, [, shade, near, far, soft]) {
    const W = wall.clientWidth;
    const H = wall.clientHeight;
    const size = parseFloat(getComputedStyle(title).fontSize);
    const letters = ask ? ask.getBoundingClientRect().top : title.getBoundingClientRect().top + 0.137 * size;
    const low = (letters - wall.getBoundingClientRect().top - Math.max(14, 0.18 * size)) / H;
    // Deux minutes de plus ne changent pas la lumière : on garde celle qui est là.
    const now = [at.toFixed(3), W, H, low.toFixed(3)].join();
    if (!W || now === painted) return;
    painted = now;
    const ratio = W / H;
    const upright = ratio < 1.4;
    const w = (wall.width = Math.round(Math.max(190, Math.min(560, W / (upright ? 2 : 3.8)))));
    const h = (wall.height = Math.round(w / ratio));
    const pen = wall.getContext("2d");
    const image = pen.createImageData(w, h);
    const px = image.data;

    const [red, green, blue] = shade;
    const side = -Math.tanh(2.2 * at); // 1 : la fenêtre est à gauche, -1 : à droite
    const slope = 0.25 * side * (1 - 0.45 * at * at);
    const wide = Math.min(1.48, 0.745 * ratio);
    const middle = ratio * (0.5 - at * (upright ? 0.13 : 0.264));
    const high = low * 1.12;

    for (let col = 0; col < w; col++) {
      const x = ((col + 0.5) / w) * ratio;
      const a = (x - middle) / wide + 0.5;
      // Plus on s'éloigne de la fenêtre, plus la pénombre est large et la lumière chaude.
      const away = Math.min(1, Math.max(0, 0.5 + side * (a - 0.5)));
      const s = soft * (0.62 + 1.3 * away);
      const across = edge(a * wide, s) * edge((1 - a) * wide, s) * (1 - 0.96 * edge(0.0125 - Math.abs(a - 0.5) * wide, s * 0.8));
      const foot = low - (Math.abs(slope) * wide) / 2 + slope * (x - middle);
      const u = x / ratio - 0.5;
      const plant = (a - 0.77) * wide;
      const near1 = 0.1 * Math.exp(-(a - 0.5) * (a - 0.5) * 3);
      const [r, g, v] = near.map((c, i) => c + (far[i] - c) * away);
      for (let row = 0, o = col * 4; row < h; row++, o += w * 4) {
        const y = (row + 0.5) / h;
        const b = (foot - y) / high;
        // Le mur, un peu plus sombre vers les bords, et la lumière que la pièce lui renvoie (une cloche, sans exp).
        const room = 1.03 - 0.2 * u * u - 0.05 * y;
        const glow = near1 / (1 + 3 * (b - 0.4) * (b - 0.4));
        let sun = 0;
        if (across && b > -0.2) {
          sun = across * edge(b * high, s) * (1 - 0.94 * edge(0.0095 - Math.abs(b - 0.6) * high, s * 0.8));
          if (Math.abs(plant) < 0.14 && foot - y < 0.33) sun *= 1 - 0.95 * edge(cactus(plant, foot - y), s * 0.8);
        }
        const dr = red * room + (r - red) * glow;
        const dg = green * room + (g - green) * glow;
        const dv = blue * room + (v - blue) * glow;
        px[o] = dr + (r - dr) * sun;
        px[o + 1] = dg + (g - dg) * sun;
        px[o + 2] = dv + (v - dv) * sun;
        px[o + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
  }

  /** Le grain de l'enduit : la pente, en chaque point, d'un mur lissé à la main. Une tuile, une seule fois. */
  function plaster() {
    const n = 256;
    const tile = document.createElement("canvas");
    tile.width = tile.height = n;
    const pen = tile.getContext("2d");
    const image = pen.createImageData(n, n);
    const relief = new Float32Array(n * n);
    let seed = 7;
    // Du plus fin au plus large : des bosses au hasard, reliées en douceur.
    for (const [cells, strength] of [[128, 0.35], [64, 0.5], [32, 0.5], [12, 0.4], [5, 0.25]]) {
      const bump = new Float32Array(cells * cells);
      for (let i = 0; i < bump.length; i++) bump[i] = ((seed = (seed * 16807) % 2147483647) / 2147483647) * strength;
      // Pour chaque point d'une ligne : la bosse d'avant, celle d'après, et la part de chacune.
      const from = new Uint8Array(n);
      const to = new Uint8Array(n);
      const part = new Float32Array(n);
      for (let x = 0; x < n; x++) {
        const v = (x * cells) / n;
        from[x] = v;
        to[x] = (from[x] + 1) % cells;
        part[x] = edge(v - from[x] - 0.5, 0.5);
      }
      const line = new Float32Array(cells);
      for (let y = 0, o = 0; y < n; y++) {
        for (let i = 0; i < cells; i++) {
          const v = bump[from[y] * cells + i];
          line[i] = v + (bump[to[y] * cells + i] - v) * part[y];
        }
        for (let x = 0; x < n; x++, o++) relief[o] += line[from[x]] + (line[to[x]] - line[from[x]]) * part[x];
      }
    }
    for (let y = 0, o = 0; y < n; y++) {
      const down = ((y + 1) % n) * n;
      const up = ((y + n - 1) % n) * n;
      for (let x = 0; x < n; x++, o += 4) {
        const slope = relief[y * n + ((x + 1) % n)] - relief[y * n + ((x + n - 1) % n)] + 0.8 * (relief[down + x] - relief[up + x]);
        image.data[o] = image.data[o + 1] = image.data[o + 2] = 7 + 17 * slope;
        image.data[o + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
    set("--plaster", `url(${tile.toDataURL()})`);
  }

  // Le soleil, ici et aujourd'hui (latitude de la France, heure d'été comprise) : son midi, et la moitié de sa course.
  const sun = (t) => {
    const january = new Date(t.getFullYear(), 0, 1);
    const summer = (january.getTimezoneOffset() - t.getTimezoneOffset()) / 60;
    return [12.9 + summer, 6 + 1.85 * Math.sin((((t - january) / 864e5 - 80) / 365) * 2 * Math.PI)];
  };

  const two = (n) => String(n).padStart(2, "0");
  // Le calendrier chinois est long à préparer : seulement si une fête en dépend.
  const moon =
    status?.special.some(({ from }) => from.startsWith("lunar")) &&
    new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric" });
  const dates = (t) => {
    // Un mois bissextile s'écrit « 5bis » : c'est encore le cinquième.
    const lunar = moon ? Object.fromEntries(moon.formatToParts(t).map((p) => [p.type, p.value])) : {};
    return [`${two(t.getMonth() + 1)}-${two(t.getDate())}`, `lunar ${two(parseInt(lunar.month))}-${two(lunar.day)}`];
  };
  /** Ce qui vaut à cette heure-là, dans une liste rangée par heure de début. Avant la première : la dernière, d'hier. */
  const current = (list, h) => list.filter(([from]) => from <= h).pop() ?? list[list.length - 1];
  const doing = (t, h) => {
    const today = dates(t);
    const special = status.special.find(({ from, to, hours }) => {
      const date = today[from.startsWith("lunar") ? 1 : 0];
      return (from <= to ? date >= from && date <= to : date >= from || date <= to) && h >= hours[0] && h < hours[1];
    });
    const [, usual] = current(status[status.days[t.getDay()]] ?? status.week, h);
    return special?.text ?? (usual === "*" ? status.office[t.getDay()] : usual);
  };

  /** Met la page à cette heure-là ; `clock` affiche aussi l'heure. Renvoie ce qu'elle fait, et la durée de la traversée. */
  window.showHour = (t, clock) => {
    const h = t.getHours() + t.getMinutes() / 60 + t.getSeconds() / 3600;
    const [noon, half] = sun(t);
    const phase = (h - noon) / half;
    const s = Math.max(-1.45, Math.min(1.45, phase));
    const i = Math.max(1, DAY.findIndex(([from]) => from >= s));
    const key = between(DAY[i - 1], DAY[i], (s - DAY[i - 1][0]) / (DAY[i][0] - DAY[i - 1][0]));
    const day = 2.24 * half;
    const length = Math.abs(phase) < 1.12 ? day : 24 - day;
    const at = Math.abs(phase) < 1.12 ? phase : (((h - noon - day / 2 + 48) % 24) / length) * 2.24 - 1.12;
    const shade = `rgb(${key[1].map(Math.round)})`;
    // Mesurer d'abord, écrire ensuite : la page n'est mise en place qu'une fois.
    paint(at, key);
    set("--wall", shade);
    theme.content = shade;
    if (!status) return ["", length];
    const text = doing(t, h);
    $("status").textContent = clock ? `${t.getHours()}:${two(t.getMinutes())}\n${text}` : text;
    if (answers.length) {
      const [, slug, question, reply] = current(answers, h);
      $("answer").dataset.slug = slug;
      $("question").textContent = question;
      $("reply").textContent = reply;
    }
    return [text, length];
  };
  showHour(new Date());
  // Le grain attend que la page soit affichée.
  requestAnimationFrame(() => setTimeout(plaster));
})();
