/** Les plaques de la scène, de l'arrière vers l'avant, et les logiciels qu'elle sait composer. */
export const PLATES = ["base", "rail", "main", "strip", "side", "note", "chip", "x1", "x2"] as const;
export type Plate = (typeof PLATES)[number];

export const SCENES = ["quote", "messages", "production", "sites", "invoices", "followups", "report"] as const;
export type Scene = (typeof SCENES)[number] | "you" | "answer";

/** Quelles plaques chaque logiciel utilise ; les autres se retirent. */
export const USES: Record<Scene, readonly Plate[]> = {
  quote: ["base", "main", "strip", "side", "note", "chip"],
  messages: ["base", "rail", "main", "side", "chip"],
  production: ["base", "main", "strip", "side", "chip"],
  sites: ["base", "main", "strip", "side", "chip"],
  invoices: ["base", "main", "note", "chip"],
  followups: ["base", "main", "note", "chip"],
  report: ["base", "main", "strip", "side", "chip"],
  you: ["base", "rail", "main", "strip", "side", "note", "chip"],
  answer: ["base"],
};

/** Moment (ms) où la notification arrive, une fois le logiciel assemblé. */
export const CHIP_AT: Record<Scene, number> = {
  quote: 3300, messages: 2000, production: 900, sites: 1900, invoices: 2300, followups: 2900, report: 1700, you: 0, answer: 0,
};

/** Temps passé sur chaque logiciel une fois assemblé (ms). */
export const HOLD = 5600;

/** Les deux lumières de chaque logiciel ; « block » est le bloc de verre encore vierge. */
export const GLOWS: Record<Scene | "block", readonly [string, string]> = {
  quote: ["#ff8a3d", "#ff3d6e"], messages: ["#1fc7a6", "#2f7bff"], production: ["#2f7bff", "#7a4dff"], sites: ["#8fcf3c", "#1fc7a6"],
  invoices: ["#a463ff", "#ff5fa8"], followups: ["#ff3f68", "#ff8a3d"], report: ["#ffb400", "#ff5a3d"],
  you: ["#12b9d6", "#7a5cff"], answer: ["#4c8dff", "#12b9d6"], block: ["#12b9d6", "#7a5cff"],
};

export function money(locale: string) {
  const f = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  return (n: number) => f.format(n);
}
