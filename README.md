# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure pour les PME), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | tout tient dans **un écran**, sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Démos | nos **vraies** démos, photographiées par un robot (`vitrine/`) ; la liste et l'ordre viennent du portail |
| Contenu | fichiers JSON par langue dans `src/content/` |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

**Un Excel devient l'une de nos vraies applis.** Nos clients commencent presque tous par un Excel. La page s'ouvre sur l'un
d'eux ; le nom « **Devmaster** » passe dessus, de bas en haut, et laisse derrière lui le logiciel qu'il est devenu, avec les
mêmes données, au même endroit. Un film se joue ensuite tout seul : un doigt ouvre deux ou trois écrans, puis vient une autre
démo, un autre métier, son Excel, son appli.

- **On peut toucher** : le menu de l'appli ouvre ses écrans, et l'appli défile dans sa fenêtre. Le film s'arrête aussitôt.
- **Les métiers** sont en dessous, comme les modes d'un appareil photo : on les touche, on les fait glisser, on balaie la fenêtre.
- **Le nom se tire** : l'Excel de l'écran qu'on regarde revient sous le doigt ; on lâche, il remonte.
- **Un seul bouton**, « Contactez-nous », qui se partage en deux : WhatsApp ou e-mail, le message déjà commencé. En Chine,
  WhatsApp est bloqué : la page chinoise propose l'e-mail d'abord.

**L'astuce qui rend tout automatique : l'Excel n'est pas dessiné, il est calculé.** Le robot note chaque mot d'un écran et sa
place ; `src/scripts/excel.ts` range ces mots dans des cases, avec les couleurs qu'on y mettrait à la main. N'importe quelle
démo a donc son « avant », y compris celles qui n'existent pas encore. Les onglets du bas sont le menu de l'appli.

## La vitrine : comment une démo arrive sur la page

```
une démo s'allume ou change ──► le robot (serveur des démos) la photographie ──► portail ──► Netlify reconstruit le site
```

1. **Dans le portail**, l'interrupteur « devmaster.ai » d'une démo la met sur la page, à la place que lui donne le catalogue.
   Éteinte ou archivée, elle quitte le site, et ses photos ne sont plus publiques.
2. **Le robot** passe chaque nuit, une fois les démos remises à zéro : il photographie celles dont l'app, le guide ou le code du
   robot a changé, et celles dont les photos ont une semaine (leurs plannings commencent « aujourd'hui »). Il passe aussi chaque
   heure, mais seulement pour une démo qu'on vient d'allumer. `/srv/ops/vitrine`, sur `vnic-devmaster`, le lance avec le code de
   `main` ; `vitrine/send.mjs` envoie les photos au portail (`dvmstr/devmaster-portal`, `src/server/demo-photos.ts`), qui relance
   Netlify.
3. **À chaque construction**, `scripts/photos.mjs` les télécharge : du portail, sinon du site en ligne. Si ni l'un ni l'autre ne
   les a, la construction échoue et Netlify garde le site tel qu'il est. Les photos du dépôt (`public/vitrine/`) servent aux
   aperçus et aux essais. Le site ne dépend jamais d'une démo en marche.

**Au moindre doute, rien ne change.** Page d'erreur, image absente, écran disparu, moitié des mots envolée : la démo garde ses
photos d'avant, les autres continuent, et l'équipe reçoit un e-mail. Au bout de trois semaines, le robot prend quand même ce
qu'il y a. Il regarde les démos, il n'y écrit jamais.

Les visiteurs ne voient que des **photos** et les mots écrits dessus : ni code, ni accès, ni appel à la démo. Et ce sont des
démos : noms et données inventés, jamais ceux d'un client.

**Le guide d'une démo**, `vitrine/demos/<nom>.json`, dit par où entrer, quels écrans montrer et quoi cacher pour simplifier. Sans
guide, le robot se débrouille : il entre par le premier compte, ouvre le menu, garde les écrans les plus riches. Avec un guide,
c'est plus beau. En régler un :

```bash
npm ci --prefix vitrine && (cd vitrine && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright-core install --only-shell chromium)   # une fois
EFFORT=0 OUT=/tmp/essai node vitrine/robot.mjs escale    # photographie une démo, vite fait
node vitrine/apercu.mjs /tmp/essai escale                # une planche : chaque écran à côté de son Excel
sudo /srv/ops/vitrine escale                             # une fois publié : la photographie et l'envoie, sans attendre la nuit
```

| Dans un guide | |
|---|---|
| `trade` | le métier, en un mot, en trois langues ; sans lui, celui du portail |
| `enter` | les étapes pour entrer (`goto`, `click`, `fill`, `press`, `drag`, `scroll`, `wait` ; `maybe` : tant pis si elle rate), ou un jeu par langue |
| `click` | un texte, ou un sélecteur `css=…`, ou une liste (le premier qui existe). Viser une **place** (« la première réservation ») plutôt qu'un nom : ceux des démos changent avec les jours |
| `screens` | les écrans : `goto` (ou `steps`), ou bien `from` + `click` pour celui qu'on ouvre depuis un autre ; `doors` : des portes de plus, `{ "<écran>": "css=…" }`, là où l'app ferait plusieurs étapes ; `title` si celui de la page fait un mauvais nom de fichier. Le premier est celui que l'Excel devient : le plus dense, le plus spectaculaire |
| `path` | ce que le film enchaîne, éventuellement `{ "phone": […], "wide": […] }` |
| `css` | `all`, `phone`, `wide`, pour la démo ou pour un écran : **cacher** ce qui encombre, jamais falsifier |
| `quiet` | des mots à taire : la phrase qui les contient disparaît (le nom d'un logiciel tiers, par exemple) |
| `languages`, `scheme`, `service`, `webgl` | les langues de la démo ; clair ou sombre (sombre par défaut) ; lequel de ses conteneurs ; une carte 3D |
| `still` | pour une démo qui ne se remet pas à zéro chaque nuit : ses écrans où l'on peut écrire. Des mots nouveaux sans nouvelle version viennent d'un visiteur : ils ne finissent pas sur la page |

## L'allure

Du noir, du blanc, un gris, et une seule note vive : le cyan. Les applis, elles, gardent chacune leur personnalité : claires,
sombres, colorées. C'est le « sur mesure ». Autour, rien : une phrase, une fenêtre, une rangée de métiers, un bouton.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant dans une langue bloque le
build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp, hébergeur) : `src/lib/site.ts`.

- **Peu de mots.** Avant d'ajouter une phrase, en retirer une.
- **L'offre exacte** : une première version, essayée avant de signer le devis. L'audit est payant : ne jamais écrire
  « gratuit ».
- `excel` : les noms de fichier (`{t}` : le titre de l'écran, `{y}` : l'année) et ce qui traîne autour du tableau.

## Commandes

```bash
npm install
npm run dev      # http://localhost:4321, rechargement instantané
npm run check    # vérification des types + build complet (à lancer avant de publier)
npm run build    # les photos des démos, puis le site dans dist/
npm run preview  # sert dist/ en local
```

Node 22.12 ou plus récent (24 recommandé, voir `.nvmrc`).

## Organisation

```
src/
  content/                    textes (JSON par langue) — schéma dans src/content.config.ts
  pages/[...locale]/          accueil (index.astro) et mentions légales, en / fr / zh
  scripts/home.ts             l'accueil : l'arrivée, le film, les gestes, le nom qu'on tire
  scripts/frame.ts            la fenêtre : les écrans d'une démo, leurs portes, le passage d'une démo à l'autre
  scripts/excel.ts            calcule et dessine l'Excel d'avant, à partir d'un écran
  scripts/pass.ts             le passage : le nom, et le bord de l'Excel qui le suit
  scripts/contact.ts          le bouton qui se partage en deux
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts)
  styles/                     base commune (global.css), la fenêtre (frame.css)
public/vitrine/               les photos des démos, dernières connues : index.json, <démo>/<langue>.json, img/
vitrine/                      le robot : robot.mjs, survey.js (ce qu'il relève), send.mjs, apercu.mjs, nuit.sh, demos/ (guides)
scripts/                      photos.mjs (avant chaque build), icônes, images de partage (og/)
```

## Choix techniques à connaître

- **L'Excel n'est qu'un cache** posé sur la page, dont le bord suit le nom ; dessous, la page est déjà la vraie. Tout le passage
  tient à une valeur, la hauteur du bord (`Pass.at`) : on peut tirer le nom dans les deux sens et le lâcher n'importe quand.
- **Sans JavaScript**, avec « réduire les animations », ou au retour d'une autre page, on voit tout de suite l'appli.
- **Deux formats** : les photos « téléphone » (402 px de large, jusqu'à 1500 de haut, la barre d'onglets prise à part) et
  « ordinateur » (1280 × 800), choisi à partir de 900 px de large.
- **iPhone** : rien n'est `position: fixed`. Safari coupe ces éléments au-dessus de sa barre d'adresse et peint lui-même le
  reste d'une couleur unie ; un contenu ordinaire continue sous la barre.
- **Langue** : à la racine, Netlify suit la langue du navigateur (`public/_redirects`) ; les liens du site vers l'anglais
  ajoutent `?lang=en`. Vraies pages par langue (`lang`, titre, description, `hreflang`, `sitemap-index.xml`, données
  structurées, image de partage). Mentions légales en `noindex`. Une démo s'affiche dans la langue de la page si elle l'a.
- **Police** : sur Mac et iPhone, la police système (San Francisco) ; ailleurs, Inter, incluse dans le site et chargée
  seulement si nécessaire.
- **Aucun appel externe** au chargement, ni cookie, ni traceur, ni stockage dans le navigateur.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare).
- **Aperçus Netlify** : Netlify y pose son outil, 48 px fixes en bas de la page. La CSP en bloque le contenu, il n'en
  resterait qu'une bande blanche : `global.css` le cache. Il n'existe pas en production.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.jpg` (1200×630) : `scripts/og/make-og.mjs` photographie la page, le nom tiré à
  mi-hauteur. À relancer si l'allure change.
