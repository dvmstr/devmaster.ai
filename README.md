# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure pour les PME), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | exactement **un écran**, où rien ne défile, sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Démos | nos **vraies** démos, filmées par un robot (`vitrine/`) ; la liste et l'ordre viennent du portail |
| Contenu | fichiers JSON par langue dans `src/content/` |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

**Une idée s'écrit, un logiciel arrive.** La page s'ouvre sur un Excel, comme en ont presque tous nos clients. Sous lui, une
barre, comme celle d'une IA, où une idée s'écrit toute seule : « Le planning de mes hôtels ». La lumière en part, avec le nom
« **Devmaster** », et remonte l'Excel : chacune de ses cases s'en détache, change d'allure et va se poser à sa place dans le
logiciel qu'il devient, l'une de nos **vraies** démos. Alors son film se joue, une douzaine de secondes : l'appli en train de
servir. Puis un autre Excel descend sur la page, avec une autre idée, un autre métier ; et ainsi de suite, sans fin.

- **On ne change jamais de logiciel sans passer par son Excel.** C'est la règle de la page, quoi que fasse le visiteur. Il descend
  tout seul à la fin d'un film ; quand on touche un métier, ou qu'on écrit son idée ; quand on tire le nom ; et quand on pousse de
  côté la rangée, la fenêtre ou l'Excel lui-même (les flèches du clavier et le trackpad aussi). Là, il tombe **sous le doigt** ;
  tant qu'on pousse, ce sont les Excel des métiers qui défilent, et une lumière balaie la page de l'un à l'autre ; on lâche, et il
  devient le logiciel. Revenir d'où l'on vient le fait remonter, et le film reprend où il en était.
- **Il ne gêne jamais qui choisit** : il s'arrête juste au-dessus des métiers. On peut donc continuer à les pousser quand il est là,
  ou en toucher un autre. La rangée est un anneau, sans début ni fin.
- **Puis un client parle.** Trois secondes après le début d'un film, la phrase du haut s'efface comme une buée, et l'avis d'un
  client du même métier prend sa place : il est là, à peine visible, et une lumière le lit. Il reste jusqu'à l'Excel suivant, qui
  le recouvre ; quand la lumière remonte, la phrase est revenue. Avant, après, et quelqu'un qui le confirme, sans rien ajouter à
  l'écran.
- **La barre est à lui.** Ce qu'il écrit fait venir la démo qui lui ressemble (« camping » amène l'hôtel). Il envoie : son message
  s'envole en bulle, et la barre se partage en deux, WhatsApp ou e-mail, le message déjà écrit. En Chine, WhatsApp est bloqué :
  la page chinoise propose l'e-mail d'abord. Rien ne part du site, rien n'y est gardé. Son bouton dit toujours « Contact » : une
  flèche n'expliquait rien. Et rien ne passe derrière elle.
- **En haut** : à gauche la langue, et les mentions légales dans le même menu ; à droite, le bonhomme du logo : c'est lui, la connexion au
  portail, qui s'ouvre dans la langue de la page (`?lang=`). Au centre, le nom seul.

**L'astuce qui rend tout automatique : personne ne dessine rien.** Le film est tourné par un robot dans la vraie démo, et l'Excel
est *calculé* : le robot note chaque mot de la première image et sa place ; `src/scripts/excel.ts` range ces mots dans des cases,
et sait donc ce que chacune devient. N'importe quelle démo a son « avant » et son film, y compris celles qui n'existent pas encore.

## La vitrine : comment une démo arrive sur la page

```
une démo s'allume ou change ──► le robot (serveur des démos) la filme ──► portail ──► Netlify reconstruit le site
```

1. **Dans le portail**, l'interrupteur « devmaster.ai » d'une démo la met sur la page, à la place que lui donne le catalogue.
   Éteinte ou archivée, elle quitte le site, et ses images ne sont plus publiques.
2. **Le robot** passe chaque nuit, une fois les démos remises à zéro : il filme celles dont l'app, le guide ou le code du robot a
   changé, et celles dont le film a une semaine (leurs plannings commencent « aujourd'hui »). Il passe aussi chaque heure, mais
   seulement pour une démo qu'on vient d'allumer. Le serveur des démos le lance, avec le code de `main` ; `vitrine/send.mjs` envoie
   les films au portail, qui relance Netlify.
3. **À chaque construction**, `scripts/photos.mjs` les télécharge : du portail, sinon du site en ligne. Si ni l'un ni l'autre ne
   les a, la construction échoue et Netlify garde le site tel qu'il est. Ceux du dépôt (`public/vitrine/`) servent aux aperçus et
   aux essais. Le site ne dépend jamais d'une démo en marche.

**Au moindre doute, rien ne change.** Page d'erreur, image absente, bouton disparu, moitié des mots envolée, écran qui a changé
d'allure (la mise en scène du guide n'y reconnaît plus grand-chose) : le robot essaie une seconde fois si le film a échoué, puis
la démo garde son film d'avant, les autres continuent, et l'équipe reçoit un e-mail. Au bout de trois semaines, il prend quand même
ce qu'il y a. **Il regarde, il n'écrit jamais** : pendant le tournage, toute requête qui écrirait dans la démo reste en suspens.

Les visiteurs ne voient qu'une **vidéo** et quelques mots : ni code, ni accès, ni appel à la démo. Et ce sont des démos : noms et
données inventés, jamais ceux d'un client.

**Comment il entre** (`vitrine/door.mjs`) : par l'adresse publique de la démo, en https, comme un visiteur ; mais sans sortir du
serveur, donc sans la barrière du portail. Une démo qui vérifie d'où l'on vient ne voit pas la différence.

**Comment il filme** (`vitrine/film.mjs`). Le temps de la page n'avance que d'une image à la fois, quand on le lui demande : le
serveur peut être lent, le film a ses soixante images par seconde. Les chargements ne se voient pas. La main et la caméra ne sont
pas dans la vidéo : le robot note leur chemin, et la page les rejoue par-dessus (`src/scripts/track.ts`). La vidéo ne bouge donc
que là où l'appli bouge : nette de près, et légère (environ un mégaoctet).

**Le guide d'une démo**, `vitrine/demos/<nom>.json`, est son scénario. Sans guide, le robot se débrouille : il entre par le premier
compte, et ouvre les écrans les plus riches du menu. Avec un guide, c'est bien plus beau. En régler un :

```bash
npm ci --prefix vitrine && (cd vitrine && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright-core install --only-shell chromium)   # une fois
EFFORT=0 FORMAT=phone OUT=/tmp/essai STATE=/tmp/essai/etat.json node vitrine/robot.mjs escale    # vite fait, un seul format
node vitrine/apercu.mjs /tmp/essai escale      # une planche : son Excel, puis le film, image par image
```

**Ce dépôt est public** : ni secret, ni nom de client, ni rien qui décrive l'intérieur du serveur. Ce qui lance le robot, et les
adresses internes, restent sur le serveur des démos (documentés là-bas).

| Dans un guide | |
|---|---|
| `trade` | le métier, en un mot, en trois langues ; sans lui, celui du portail (« Secteur »). Comme `idea` et `calls`, un nouveau mot paraît dès la publication, sans attendre le prochain film |
| `idea` | l'idée qui s'écrit dans la barre avant cette démo, en trois langues : ce qu'un patron demanderait, en 25 caractères au plus (elle tient à côté du bouton, même au téléphone) |
| `calls` | les mots qui la font venir quand un visiteur les écrit, en trois langues, séparés par des espaces |
| `enter` | les étapes pour entrer (`goto`, `click`, `fill`, `press`, `drag`, `scroll`, `wait` ; `maybe` : tant pis si elle rate), ou un jeu par langue |
| `start` | où commence le film : une adresse, ou des étapes, ou `{ "phone": …, "wide": … }`. **La première image est celle que l'Excel devient** : la plus dense, la plus colorée |
| `film` | ce qu'on y fait, une liste d'étapes, ou une par format (ci-dessous) |
| `title`, `tabs` | le nom du fichier Excel et ses onglets, si le titre et le menu de l'app font mal l'affaire |
| `css` | `all`, `phone`, `wide` : **cacher** ce qui encombre, mettre en scène, jamais falsifier |
| `quiet` | des mots à taire : ce qui les contient disparaît (le nom d'un logiciel tiers, par exemple) |
| `reads` | les adresses, en expressions régulières, des requêtes POST qui ne font que lire ; toutes les autres restent en suspens |
| `languages`, `scheme`, `service`, `webgl` | les langues de la démo ; clair ou sombre (sombre par défaut) ; lequel de ses conteneurs ; une carte 3D |
| `still` | `true` pour une démo qui ne se remet pas à zéro chaque nuit. Des mots nouveaux sans nouvelle version viennent d'un visiteur : ils ne finissent pas sur la page |

| Une étape du film | |
|---|---|
| `tap` | toucher : un sélecteur `css=…`, un texte, ou une liste (le premier qui existe). `open` : l'écran suivant s'ouvre depuis ce qu'on touche ; `stay` : on reste sur le même ; sinon il se fond. `zoom` : de combien la caméra s'approche (0 : elle ne bouge pas) ; `spot` : où, dans l'élément |
| `x`, `y` | faire défiler, avec l'élan d'un doigt : de tant de pixels, ou jusqu'à un `css=…` ; `in` : quoi |
| `type` | écrire, dans le champ qu'on vient de toucher ; un texte, ou un par langue |
| `look` | la caméra seule : vers quoi, et `zoom` ; `null` : elle reprend de la hauteur |
| `drag` | `[x, y, X, Y]`, ou deux `css=…`, avec ou sans `button` : tourner autour d'une maquette, déplacer quelque chose |
| `hover`, `go` | survoler ; changer d'écran sans rien toucher |
| `hold` | combien de temps on regarde ensuite, en millisecondes. `maybe` : tant pis si l'étape rate |

Viser une **place** (« la première réservation ») plutôt qu'un nom : ceux des démos changent avec les jours, et le film se retourne
tout seul.

## L'allure

Tout part du **logo** : sa police (Exo 2), son dégradé, sa finesse. C'est son nom, en haut au centre, qui porte la lumière sur l'Excel
(`src/components/Logo.astro`), et le bouton « Contact » est fait de la même matière (`--teal`, dans `global.css`).

Du noir, du blanc, un gris, et une seule lumière : le cyan, en traits fins. Les applis, elles, gardent chacune leur
personnalité : claires, sombres, colorées. C'est le « sur mesure ». Autour, presque rien : une phrase, une fenêtre, une rangée de
métiers, une barre, tous alignés sur la même colonne (`--col`). De l'air entre chacun. Avant d'ajouter, voir ce qu'on peut enlever.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant dans une langue bloque le
build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp, hébergeur) : `src/lib/site.ts`.

- **Peu de mots.** Avant d'ajouter une phrase, en retirer une.
- **L'offre exacte** : une première version, essayée avant de signer le devis. L'audit est payant : ne jamais écrire
  « gratuit ».
- `excel` : les noms de fichier (`{t}` : le titre de l'écran, `{y}` : l'année) et la note qui traîne dans un coin (`notes`).
  Deux réserves communes à tous les métiers : chaque démo y prend les siens, à son rang. Rien à écrire pour une nouvelle démo.
- `talk` : la barre, son bouton, et ce qu'elle répond.

## Les avis des clients

Ils s'écrivent dans **le portail** (Démos → Avis), jamais ici : les mots du client, qui parle, la démo de son métier. Chaque
enregistrement reconstruit le site ; il est à jour en une minute ou deux.

- `scripts/photos.mjs` les prend avec la liste des démos (`reviews` dans `public/vitrine/index.json`) ; si le portail ne répond
  pas, ceux du site en ligne.
- Un avis ne paraît que sur les pages dont il a la traduction. Plusieurs pour une même démo : chacun son tour. Sans démo, ou si
  elle a quitté la page, il va à celles dont aucun client ne parle.
- **Aucun avis : la phrase reste**, simplement.
- La place est comptée : 68 caractères au plus, 28 en chinois (`src/lib/quote.ts`). Le portail applique la même règle et montre le
  même aperçu : changer l'un, c'est changer l'autre.
- Pour voir l'effet sans avis : en écrire un à la main dans `public/vitrine/index.json`, le temps de l'essai, puis
  `npx astro build` (`npm run build` le remplacerait par ceux du portail).

## Commandes

```bash
npm install
npm run dev      # http://localhost:4321, rechargement instantané
npm run check    # vérification des types + build complet (à lancer avant de publier)
npm run build    # les films des démos, puis le site dans dist/
npm run preview  # sert dist/ en local
```

Node 22.12 ou plus récent (24 recommandé, voir `.nvmrc`).

## Organisation

```
src/
  content/                    textes (JSON par langue) — schéma dans src/content.config.ts
  pages/[...locale]/          accueil (index.astro) et mentions légales, en / fr / zh
  scripts/home.ts             l'accueil : la boucle (une démo, un film, une démo…), les gestes
  scripts/bar.ts              la barre : l'idée qui s'écrit, celle du visiteur, WhatsApp ou e-mail
  scripts/excel.ts            calcule et dessine l'Excel d'avant, et dit ce que chaque case devient
  scripts/ring.ts             l'anneau des métiers : le doigt, l'élan, l'arrêt
  scripts/pass.ts             l'Excel qui descend et remonte, la lumière à son bord, le nom qu'on tire
  scripts/book.ts             l'Excel de chaque métier, et la lumière qui balaie la page de l'un à l'autre
  scripts/morph.ts            les cases en vol, de l'Excel à l'appli
  scripts/frame.ts            la fenêtre : la première image, puis le film
  scripts/track.ts            le chemin de la caméra et de la main
  scripts/voice.ts            la parole, en haut : notre phrase, puis l'avis d'un client
  components/Logo.astro       le logo : son bonhomme (Figure.astro) et son nom
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts), longueur d'un avis (quote.ts)
  styles/                     base commune (global.css), la fenêtre (window.css), la barre (bar.css), la parole (voice.css)
public/vitrine/               les films des démos, derniers connus : index.json, <démo>/<langue>.json, img/
vitrine/                      le robot : robot.mjs, door.mjs (il entre), film.mjs (il tourne), survey.js (il lit), send.mjs,
                              apercu.mjs, demos/ (les guides)
scripts/                      photos.mjs (avant chaque build), icônes, images de partage (og/)
```

## Choix techniques à connaître

- **L'Excel n'est qu'un cache** posé sur l'appli, dont le bord suit la lumière. Tout le passage tient à une valeur, la hauteur du
  bord (`Pass.at`), et à un ressort par case (`Morph`) : on peut tirer le nom dans les deux sens et le lâcher n'importe quand.
- **Une seule boucle** (`live`, dans `home.ts`) enchaîne films et démos. Ce que fait le visiteur n'y change que deux choses : la
  démo qui vient, et le moment où elle vient.
- **Pousser ne sort pas de la boucle** : elle attend qu'on lâche (`hand`, dans `home.ts`). Tout suit une valeur, la place sur
  l'anneau (`Ring.at`) : elle dit de combien l'Excel est descendu, puis lequel on voit. Qui reprend la main (`interrupt`) arrête ce
  qui arrivait, et l'Excel reste où il est, à qui le prend. Un métier ne se voit jamais deux fois dans la rangée : elle montre un
  peu moins d'un tour.
- **L'avis suit le temps du film** (`Frame.watched`), jamais un minuteur : film arrêté, il reste ; film repris du début, ou autre
  appli, la phrase revient. Sans vidéo (économie d'énergie), le temps passe quand même, et l'image reste assez longtemps pour le lire.
- **Le bas de la page est toujours noir**, au pixel près : dessous, Safari peint du noir, et la moindre lueur coupée s'y verrait.
  Celle du bord de l'Excel se tasse donc à mesure que la place manque (`pass.ts`), et un voile finit le reste.
- **Sans JavaScript**, avec « réduire les animations », ou au retour d'une autre page, on voit tout de suite l'appli ; sans
  animations, son film ne se joue pas.
- **Les vidéos** sont prises en entier, puis lues depuis la mémoire : elles ne s'arrêtent jamais en route. Un iPhone en économie
  d'énergie refuse de les lancer seul : elles partent au premier toucher, et les démos s'enchaînent en attendant.
- **Deux formats** : « téléphone » (376 × 450) et « ordinateur » (1152 × 720), choisi à partir de 900 px de large. La fenêtre a
  les mêmes proportions ; les changer, c'est changer `FORMATS` dans `vitrine/robot.mjs` **et** la page.
- **iPhone** : rien n'est `position: fixed`. Safari coupe ces éléments au-dessus de sa barre d'adresse et peint lui-même le
  reste d'une couleur unie. La page fait `100svh`, la hauteur visible quand sa barre est dépliée, et ne défile pas.
- **Langue** : à la racine, Netlify suit la langue du navigateur (`public/_redirects`) ; les liens du site vers l'anglais
  ajoutent `?lang=en`. Vraies pages par langue (`lang`, titre, description, `hreflang`, `sitemap-index.xml`, données
  structurées, image de partage). Mentions légales en `noindex`. Une démo s'affiche dans la langue de la page si elle l'a.
- **Police** : Exo 2, celle du logo, la même sur tous les appareils, incluse dans le site : le latin, graisses 200 à 500 (41 Ko,
  préchargée). Les idéogrammes prennent la police chinoise du système.
- **Aucun appel externe** au chargement, ni cookie, ni traceur, ni stockage dans le navigateur.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare).
- **Aperçus Netlify** : Netlify y pose son outil, 48 px fixes en bas de la page. La CSP en bloque le contenu, il n'en
  resterait qu'une bande blanche : `global.css` le cache. Il n'existe pas en production.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.jpg` (1200×630) : `scripts/og/make-og.mjs` photographie la page, la lumière à
  mi-hauteur. À relancer si l'allure change.
