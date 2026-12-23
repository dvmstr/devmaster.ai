// @ts-check
import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";

// Site vitrine statique : chaque page (EN à la racine, FR sous /fr/, ZH sous /zh/) est générée en HTML
// complet au build. Aucun appel à un service externe au chargement.
export default defineConfig({
  site: "https://devmaster.ai",
  // Pas de coloration de code (le site n'en affiche pas) : évite des styles « inline » incompatibles avec la CSP.
  markdown: { syntaxHighlight: false },
  // Styles intégrés à chaque page : pas d'aller-retour bloquant avant le premier affichage (pages d'atterrissage).
  build: { format: "directory", inlineStylesheets: "always" },
  // Styles compris par les iPhone de 2016 (iOS 15).
  vite: { build: { cssTarget: ["safari15", "ios15"] } },
  // Politique de sécurité (CSP) par empreintes : Astro calcule les hashs de ses scripts et styles et
  // les déclare dans une balise <meta>. Aucun script ni style « inline » non déclaré ne peut s'exécuter.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        // Les films des démos : pris en entier, puis lus depuis la mémoire.
        "media-src 'self' blob:",
        "base-uri 'self'",
        "form-action 'none'",
        "object-src 'none'",
      ],
    },
  },
  // Exo 2, la police du logo, la même sur tous les appareils ; seulement les graisses qu'on utilise (200 à 500).
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Exo 2",
      cssVariable: "--font-exo",
      fallbacks: ["sans-serif"],
      options: {
        variants: [
          {
            src: ["./src/assets/fonts/exo2-latin-wght-200-500.woff2"],
            weight: "200 500",
            style: "normal",
            display: "block",
            unicodeRange: [
              "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
            ],
          },
        ],
      },
    },
  ],
  integrations: [
    sitemap({
      i18n: { defaultLocale: "en", locales: { en: "en", fr: "fr", zh: "zh-CN" } },
      // Les mentions légales ne sont pas indexées (balise noindex) : inutile de les proposer.
      filter: (page) => !page.includes("/legal"),
    }),
  ],
});
