/** Ce qu'un avis prend de place, et de temps à lire : ses lettres, un idéogramme en valant deux et demie. */
export const weigh = (text: string) => [...text].reduce((sum, c) => sum + (/\p{Script=Han}/u.test(c) ? 2.4 : 1), 0);

/** Au-delà, il s'écrit un peu plus petit, pour tenir encore sur deux lignes au téléphone, et sur une seule sur ordinateur. */
export const LONG = 58;
/** Au-delà, il ne tient plus : on en choisit le meilleur morceau. */
export const MOST = 68;
