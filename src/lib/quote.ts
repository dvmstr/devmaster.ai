/** Ce qu'un avis prend de place, et de temps à lire : ses lettres, un idéogramme en valant deux et demie. */
export const weigh = (text: string) => [...text].reduce((sum, c) => sum + (/\p{Script=Han}/u.test(c) ? 2.4 : 1), 0);

/** Au-delà, il s'écrit un peu plus petit, pour tenir encore sur deux lignes au téléphone, et sur une seule sur ordinateur. */
export const LONG = 58;
/** Au-delà, il ne tient plus : on en choisit le meilleur morceau. */
export const MOST = 68;

/**
 * Où il passe à la ligne : jamais juste après un petit mot (« le », « si », « the »), qui reste avec le suivant. En chinois, où rien ne
 * sépare les mots, seulement entre ces morceaux, après une virgule ou un point.
 */
export const parts = (text: string) => text.replace(/(?<=^|\s)(\p{Script=Latin}{1,3})\s/gu, "$1\u00a0").split(/(?<=[，。、；：！？])(?=.)/u);
