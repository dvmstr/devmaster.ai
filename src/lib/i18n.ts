/** Langues du site. L'anglais est à la racine (/), le français sous /fr/, le chinois sous /zh/. */
export const LOCALES = ["en", "fr", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_META: Record<Locale, { htmlLang: string; ogLocale: string; name: string; quotes: [open: string, close: string] }> = {
  en: { htmlLang: "en", ogLocale: "en_US", name: "English", quotes: ["“", "”"] },
  // Avec leurs espaces insécables : un guillemet ne reste jamais seul au bout d'une ligne.
  fr: { htmlLang: "fr", ogLocale: "fr_FR", name: "Français", quotes: ["«\u00a0", "\u00a0»"] },
  zh: { htmlLang: "zh-CN", ogLocale: "zh_CN", name: "中文", quotes: ["“", "”"] },
};

/** Chemin d'une page dans une langue : localePath("fr", "/legal/") → "/fr/legal/". */
export function localePath(locale: Locale, path = "/"): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return locale === DEFAULT_LOCALE ? clean : `/${locale}${clean === "/" ? "/" : clean}`;
}

/** Lien vers l'accueil d'une langue : à la racine, Netlify suit la langue du navigateur, sauf demande (public/_redirects). */
export const homePath = (locale: Locale) => (locale === DEFAULT_LOCALE ? `/?lang=${DEFAULT_LOCALE}` : localePath(locale));

/** Paramètres de getStaticPaths pour une route [...locale] (la langue par défaut n'a pas de préfixe). */
export function localeStaticPaths() {
  return LOCALES.map((locale) => ({ params: { locale: locale === DEFAULT_LOCALE ? undefined : locale }, props: { locale } }));
}
