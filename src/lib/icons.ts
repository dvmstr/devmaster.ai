/** Icônes au trait (tracés Lucide, licence ISC), rendues en SVG au build par components/Icon.astro (zéro JS). */
export type IconNode = [tag: string, attrs: Record<string, string>][];
const p = (...d: string[]): IconNode => d.map((v) => ["path", { d: v }]);
export const ICONS = {
  ArrowRight: p("M5 12h14", "m12 5 7 7-7 7"),
  ArrowUp: p("M12 19V5", "m5 12 7-7 7 7"),
  ArrowUpRight: p("M7 17 17 7", "M8 7h9v9"),
  Check: p("M20 6 9 17l-5-5"),
  ChevronDown: p("m6 9 6 6 6-6"),
  ChevronLeft: p("m15 18-6-6 6-6"),
  Plus: p("M12 5v14", "M5 12h14"),
  Close: p("M18 6 6 18", "m6 6 12 12"),
  Mail: [["rect", { width: "20", height: "16", x: "2", y: "4", rx: "3" }], ["path", { d: "m3 7.5 7.9 5.3a2 2 0 0 0 2.2 0L21 7.5" }]],
  Message: p("M7.9 20A9 9 0 1 0 4 16.1L2 22Z"),
  Document: p("M15 2H7a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7Z", "M14 2v4a2 2 0 0 0 2 2h4", "M16 13H8", "M13 17H8"),
  Search: [["circle", { cx: "11", cy: "11", r: "7.5" }], ["path", { d: "m21 21-4.3-4.3" }]],
  Chart: p("M5 21v-6", "M12 21V4", "M19 21V10"),
  Gantt: p("M4 6h9", "M8 12h10", "M6 18h7"),
  Quote: p("M8 7h8", "M8 11h8", "M8 15h4", "M5 3h14a1 1 0 0 1 1 1v17l-3-2-2.5 2-2.5-2-2.5 2L7 19l-3 2V4a1 1 0 0 1 1-1Z"),
  People: [["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }], ["circle", { cx: "9", cy: "7", r: "4" }], ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }], ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }]],
  Alert: p("M12 8v5", "M12 16.8v.2", "M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"),
  Pause: p("M9 6v12", "M15 6v12"),
  Play: p("M8 5.5v13l10.5-6.5Z"),
} satisfies Record<string, IconNode>;
export type IconName = keyof typeof ICONS;
