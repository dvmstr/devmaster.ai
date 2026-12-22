import { createHash } from "node:crypto";
import source from "../scripts/hour.js?raw";

/**
 * Le script qui met la page à l'heure du visiteur (src/scripts/hour.js), sans ses commentaires. Il est écrit dans la
 * page pour agir avant le premier affichage ; la politique de sécurité (CSP) n'accepte un tel script que si chaque
 * page déclare son empreinte, avant tout le reste : `Astro.csp?.insertScriptHash(HOUR.hash)`.
 */
const script = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\n\s*/g, "\n").trim();
export const HOUR = { script, hash: `sha256-${createHash("sha256").update(script).digest("base64")}` as const };
