# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure pour les PME), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | tout tient dans **un écran**, sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Poids | une quinzaine de Ko en tout, police comprise sur Mac et iPhone ; aucune image, aucune bibliothèque |
| Contenu | fichiers JSON par langue dans `src/content/` |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

« **C'était un Excel.** » La page s'ouvre sur un planning Excel comme on en voit partout (« NE PAS TOUCHER », « #VALEUR! »,
« JAMAIS Karim et Paul ensemble !!! »). Le nom « **Devmaster** » passe dessus, de bas en haut, et laisse derrière lui un
logiciel. À mi-hauteur il ralentit : l'avant et l'après, d'un seul regard. Ce que fait l'entreprise, fait par son nom.

- La note rouge du tableau est devenue un **interrupteur** : il s'allume tout seul une fois, et le planning obéit. On peut
  aussi déplacer une affectation ; la personne est prévenue, la règle est respectée.
- **Le nom se tire** : l'Excel revient sous le doigt ; on lâche, il remonte. Tiré à fond, ou simplement touché, il en ramène
  **un autre** : des commandes, des interventions. On ne vend pas des plannings. Toucher « Excel » dans le titre fait pareil.
- « **Et le vôtre ?** » : le visiteur ouvre **son** fichier, et la page fait pareil avec lui, sous ses yeux. « C'était
  *votre* Excel. » C'est l'offre de Devmaster, en vrai : essayer avant de signer.

**Son fichier ne quitte jamais son appareil** : il est lu dans le navigateur, rien n'est envoyé ni gardé. La CSP
(`connect-src 'self'`) l'interdit de toute façon. C'est écrit sur la page, et cela doit rester vrai.

Une seule action est visible ; le téléphone, WhatsApp et l'e-mail sont dans le panneau qu'elle ouvre. En Chine, WhatsApp est
bloqué : la page chinoise écrit par e-mail.

## L'allure

**Allumé ou éteint, et rien entre les deux.** Du noir, du blanc, un gris, et une seule note vive : le cyan. Allumé, blanc ou
cyan : ce qui compte. Éteint, gris : le reste. Ni cadre, ni ombre, ni dégradé, ni halo ; ce sont les alignements qui font le
tableau. La lumière qui suit le nom est la seule exception, et elle s'en va avec lui.

Dans une liste, c'est le sens qui allume : ce qui attend est blanc, ce qui est en cours est cyan, ce qui est fini s'éteint.
Une seule teinte chaude, et seulement pour un problème (`--warn`). Les mots qui décident sont dans `MEANING`, `views.ts`.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant ou trop long dans
une langue bloque le build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp,
hébergeur) : `src/lib/site.ts`.

- **Peu de mots** : trente au premier écran. Avant d'ajouter une phrase, en retirer une.
- **L'offre exacte** : une première version, essayée avant de signer le devis. L'audit est payant : ne jamais écrire
  « gratuit ».
- **`sheet`** est l'Excel de l'accueil : le planning (`plan`, une lettre par case), ce qui y est écrit (`cells`), la règle
  (`rule`), et ce qui traîne autour (`notes` : ligne et colonne depuis le premier prénom, texte, allure). Noms, lieux et
  chiffres sont inventés : jamais ceux d'un client.
- **`more`**, ce sont les autres Excel qu'on fait venir en tirant le nom. Ils passent par le même chemin que le fichier d'un
  visiteur : il suffit d'écrire les lignes comme on les taperait dans un tableur (`{d3}` : le jeudi de la semaine affichée).
- En chinois, une phrase ne se coupe qu'à la ponctuation.

## Commandes

```bash
npm install
npm run dev      # http://localhost:4321, rechargement instantané
npm run check    # vérification des types + build complet (à lancer avant de publier)
npm run build    # site dans dist/
npm run preview  # sert dist/ en local
```

Node 22.12 ou plus récent (24 recommandé, voir `.nvmrc`).

## Organisation

```
src/
  content/                    textes (JSON par langue) — schéma dans src/content.config.ts
  pages/[...locale]/          accueil (index.astro) et mentions légales, en / fr / zh
  scripts/home.ts             l'accueil : l'arrivée, la règle, le nom qu'on tire, le fichier du visiteur
  scripts/sheet.ts            dessine l'Excel d'avant
  scripts/pass.ts             le passage : le nom, le bord de l'Excel, et ce qui se déplie derrière
  scripts/schedule.ts         un planning qui se touche (doigt, souris, flèches)
  scripts/open.ts             ouvre le fichier du visiteur ; chargé seulement à ce moment-là, avec les trois suivants :
  scripts/lire.ts             lit un .xlsx ou un .csv, sans bibliothèque
  scripts/comprendre.ts       trouve le vrai tableau, et ce que dit chaque colonne
  scripts/views.ts            en fait une liste (recherche, filtres, fiches) ou un planning
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts)
  styles/global.css           base commune : couleurs, police, tailles des phrases
  styles/app.css              l'allure du petit logiciel
public/                       icônes, images de partage (og/), robots.txt, _headers, _redirects
scripts/                      génération des icônes (make-icons.mjs) et des images de partage (og/)
```

## Choix techniques à connaître

- **Le logiciel est dans la page dès le départ**, en vrai HTML ; l'Excel n'est qu'un cache posé dessus, dont le bord suit le
  nom. Sans JavaScript, avec « réduire les animations », ou au retour d'une autre page, on voit donc tout de suite le logiciel.
- **Tout le passage tient à une valeur**, la hauteur du bord (`Pass.at`). Chaque élément attend replié à la place de sa case,
  et se déplie en ressort quand le bord la franchit : on peut tirer le nom dans les deux sens et le lâcher n'importe quand.
- **L'Excel se cale sur le logiciel**, pas l'inverse : `ours()`, dans `home.ts`, mesure la page et en déduit la largeur des
  colonnes et la hauteur des lignes. Changer la mise en page ne demande rien ici.
- **Le rythme** est en haut de `app.css` : une ligne du planning (`--row`), l'écart entre deux (`--between`), un petit vide
  (`--near`), un grand (`--far`). Le téléphone les tire de la hauteur de l'écran, l'ordinateur du corps du texte.
- **La semaine est toujours la bonne** : celle en cours, ou la prochaine sans jour férié.
- **iPhone** : rien n'est `position: fixed`. Safari coupe ces éléments au-dessus de sa barre d'adresse et peint lui-même le
  reste d'une couleur unie ; un contenu ordinaire continue sous la barre. À la rotation, il annonce la nouvelle taille avant
  l'orientation.
- **Langue** : à la racine, Netlify suit la langue du navigateur (`public/_redirects`) ; les liens du site vers l'anglais
  ajoutent `?lang=en`. Vraies pages par langue (`lang`, titre, description, `hreflang`, `sitemap-index.xml`, données
  structurées, image de partage). Mentions légales en `noindex`.
- **Police** : sur Mac et iPhone, la police système (San Francisco) ; ailleurs, Inter, incluse dans le site et chargée
  seulement si nécessaire.
- **Aucun appel externe**, ni cookie, ni traceur, ni stockage dans le navigateur.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare).
- **Aperçus Netlify** : Netlify y pose son outil, 48 px fixes en bas de la page. La CSP en bloque le contenu, il n'en
  resterait qu'une bande blanche : `global.css` le cache. Il n'existe pas en production. Un test ne doit donc rien retirer
  d'un aperçu avant de le regarder.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.jpg` (1200×630) : `scripts/og/make-og.mjs` photographie la page, le nom tiré à
  mi-hauteur. À relancer si le planning ou l'allure changent.
