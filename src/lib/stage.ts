/** Les plaques de la scène, de l'arrière vers l'avant, et les logiciels qu'elle sait composer. */
export const PLATES = ["base", "rail", "main", "strip", "side", "note", "chip", "x1", "x2"] as const;
export type Plate = (typeof PLATES)[number];

export const SCENES = ["quote", "messages", "production", "sites", "invoices", "followups", "report"] as const;
export type Scene = (typeof SCENES)[number] | "you";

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
};

/** Moment (ms) où la notification arrive, une fois le logiciel assemblé. */
export const CHIP_AT: Record<Scene, number> = {
  quote: 3300, messages: 2000, production: 900, sites: 1900, invoices: 2300, followups: 2900, report: 1700, you: 0,
};

/** Temps passé sur chaque logiciel une fois assemblé (ms). */
export const HOLD = 5600;

export function money(locale: string) {
  const f = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  return (n: number) => f.format(n);
}
