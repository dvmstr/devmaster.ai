import type { Locale } from "./i18n";

/** Coordonnées et réglages du site (une seule source, utilisée par les pages, le JSON-LD et les mentions légales). */
export const SITE = {
  url: "https://devmaster.ai",
  name: "Devmaster",
  email: "tim@devmaster.ai",
  whatsappUrl: "https://wa.me/33767496267",
  /** Espace client (portail des démos et des accès). */
  portalUrl: "https://portal.devmaster.ai/",
  /**
   * Le logiciel dévoilé en premier (identifiant de démo du portail) ; les autres suivent dans l'ordre du catalogue.
   * Il fait la première impression : un écran clair, coloré, qui se comprend sans lire.
   */
  openingDemo: "nuvaxo",
  /** Hébergeur à citer dans les mentions légales (à changer avec l'hébergement). */
  host: {
    name: "Netlify, Inc.",
    address: {
      en: "512 2nd Street, Floor 2, San Francisco, CA 94107, United States",
      fr: "512 2nd Street, Floor 2, San Francisco, CA 94107, États-Unis",
      zh: "512 2nd Street, Floor 2, San Francisco, CA 94107, 美国",
    } satisfies Record<Locale, string>,
  },
} as const;

/** Sections de la page d'accueil, dans l'ordre (ancres de navigation). */
export const SECTION_IDS = ["solutions", "process", "results", "cta-final"] as const;
