import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { SOLUTION_KEYS, type SolutionKey } from "./lib/solutions";

/**
 * Tout le texte du site, un fichier par langue. Le schéma est vérifié au build : un champ oublié dans une langue
 * fait échouer la publication, le site en ligne n'est jamais cassé.
 *   site/<langue>.json   : pages, navigation, FAQ
 *   scenes/<langue>.json : les logiciels qui se composent sur l'accueil (phrase + textes de leur interface)
 *   legal/<langue>.json  : mentions légales
 */
/** Typographie française : espace insécable devant ? ! : ; » et après «, et « est-ce » jamais coupé en fin de ligne. */
const typo = (s: string) => s.replace(/ (?=[?!:;»])/g, "\u00a0").replace(/« /g, "«\u00a0").replace(/est-ce/g, "est-\u2060ce");
const text = z.string().min(1).transform(typo);
const withSlot = (slot: string) => z.string().includes(slot, { error: `doit contenir ${slot}` }).transform(typo);
const pair = z.tuple([text, text]);
const triple = z.tuple([text, text, text]);

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text }),
    a11y: z.object({
      skipToContent: text, home: text, languageMenu: text, menu: text, close: text,
      pause: text, play: text, scenes: text, stage: text, mainNav: text,
    }),
    nav: z.object({ work: text, method: text, clientArea: text, contact: text }),
    home: z.object({
      title: pair, question: text, yourTurn: text, placeholder: text, build: text, send: text, sendLabel: text,
      after: text, byEmail: text, message: withSlot("{text}"), mailSubject: text,
    }),
    contact: z.object({ title: text, whatsapp: text, phone: text, email: text }),
    work: z.object({
      title: text, metaTitle: text, lead: text, all: text, filter: text, tour: text, message: withSlot("{name}"),
      invited: text, open: text, next: text, back: text, yours: text, yoursCta: text, empty: text,
    }),
    method: z.object({
      title: text, metaTitle: text, metaDescription: text,
      steps: z.array(z.object({ name: text, title: text, text })).length(3),
    }),
    /** Titres des besoins (étiquettes et filtre des réalisations), par clé du portail. */
    solutions: z.object(Object.fromEntries(SOLUTION_KEYS.map((k) => [k, text])) as Record<SolutionKey, typeof text>),
    /** Catalogue des services pour les moteurs de recherche (données structurées). */
    services: z.array(z.object({ title: text, description: text })).min(1),
    faq: z.object({ title: text, items: z.array(z.object({ question: text, answer: text })).min(1) }),
    footer: z.object({ legal: text, copyright: withSlot("{year}") }),
    notFound: z.object({ title: text, description: text, back: text }),
  }),
});

const base = { sentence: text, app: text, tab: text, chip: text, chipSub: text, mini: text, miniValue: text };
const scenes = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/scenes" }),
  schema: z.object({
    quote: z.object({ ...base, product: text, size: text, woods: triple, lines: z.array(pair).length(3), total: text, sign: text }),
    messages: z.object({
      ...base, people: z.array(pair).length(4), when: text, in: text, out: text, auto: text, room: text, roomSub: text, code: text,
    }),
    production: z.object({
      ...base, kpis: z.array(pair).length(3), days: z.array(text).length(5), machines: z.array(text).length(4),
      orders: z.array(text).length(7), side: text, sideSub: text,
    }),
    sites: z.object({ ...base, query: text, building: text, buildingSub: text, docs: z.array(pair).length(3) }),
    invoices: z.object({
      ...base, supplier: text, number: text, invoice: text, date: text, items: z.array(pair).length(3), total: text,
      totalValue: text, cols: triple, rows: z.array(triple).length(4), read: text,
    }),
    followups: z.object({ ...base, cols: triple, cards: z.array(pair).length(5), mail: text, mailTo: text }),
    report: z.object({ ...base, headline: text, revenue: text, days: z.array(text).length(7), shops: z.array(pair).length(3) }),
    you: z.object({ app: text, line: text, sub: text }),
  }),
});

const legal = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/legal" }),
  schema: z.object({
    meta: z.object({ title: text, description: text }),
    pageTitle: text,
    sections: z.array(z.object({
      title: text,
      content: z.array(z.object({ label: z.string().optional(), text })).default([]),
      details: z.array(z.object({ label: z.string().optional(), text })).optional(),
      attribution: z.string().optional(),
      subsections: z.array(z.object({ title: text, content: z.array(z.object({ text })) })).optional(),
    })),
  }),
});

export const collections = { site, scenes, legal };
