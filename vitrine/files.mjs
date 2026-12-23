/** Les fichiers dont parle une fiche : la première image de chaque format, et son film. Leur nom est leur contenu. */
export const FORMATS = ["phone", "wide"];
export const files = (sheet) => FORMATS.flatMap((f) => (sheet[f] ? [`${sheet[f].src}.avif`, `${sheet[f].src}.webp`, `${sheet[f].film}.mp4`] : []));
