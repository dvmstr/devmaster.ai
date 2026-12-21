import type { Scene } from "./stage";

type Known = Exclude<Scene, "you" | "answer">;

/**
 * De la phrase du visiteur aux logiciels qui y répondent : des racines de mots, dans les trois langues à la fois
 * (on écrit souvent dans une autre langue que celle de la page). Tout se passe dans le navigateur : la phrase n'est
 * envoyée nulle part tant que le visiteur ne la partage pas lui-même.
 */
const STEMS: Record<Known, string[]> = {
  quote: ["devis", "chiffrage", "chiffrer", "tarif", "prix", "propale", "proposition", "configurateur", "catalogue", "quot", "pricing", "price", "estimat", "proposal", "报价", "价格", "估价", "方案"],
  messages: ["message", "mail", "e-mail", "repond", "repons", "client", "whatsapp", "telephone", "appel", "support", "sav", "reserv", "week-end", "nuit", "accueil", "question", "chat", "sms", "standard", "repl", "answer", "customer", "guest", "phone", "call", "booking", "inbox", "service client", "消息", "客户", "客服", "回复", "邮件", "电话", "预订", "微信"],
  production: ["production", "atelier", "usine", "planning", "planif", "retard", "chantier", "machine", "equipe", "stock", "livraison", "commande", "tournee", "organis", "horaire", "schedul", "plan ", "workshop", "factory", "plant", "deliver", "order", "late", "delay", "shift", "team", "inventor", "roster", "生产", "车间", "工厂", "排产", "排班", "库存", "订单", "交付", "延期", "进度"],
  sites: ["document", "plan d", "un plan", "les plans", "retrouv", "cherch", "batiment", "immeuble", "immobil", "patrimoine", "dossier", "fichier", "archive", "drive", "contrat", "diagnostic", "maintenance", "find", "search", "file", "folder", "building", "floor plan", "property", "contract", "looking for", "文件", "图纸", "查找", "找", "楼", "合同", "资料", "房产"],
  invoices: ["factur", "paperass", "administrat", "saisi", "recopi", "compta", "fournisseur", "tva", "papier", "note de frais", "bon de", "rapproch", "impaye", "paiement", "invoice", "accounting", "bookkeep", "supplier", "receipt", "expense", "data entry", "by hand", "copy", "payment", "发票", "录入", "会计", "供应商", "账", "报销", "付款", "手工"],
  followups: ["relanc", "prospect", "lead", "vente", "commercia", "crm", "suivi", "oubli", "rappel", "recrut", "candidat", "embauch", "cv", "sales", "follow", "forget", "remind", "recruit", "hiring", "candidate", "deal", "pipeline", "跟进", "销售", "线索", "招聘", "候选", "忘记", "潜在"],
  report: ["tableau", "excel", "compte rendu", "comptes rendus", "reunion", "meeting", "minutes", "周报", "月报", "报告", "会议", "chiffre", "report", "statist", "bilan", "suivre mes", "kpi", "marge", "resultat", "lundi", "analyse", "indicateur", "spreadsheet", "dashboard", "figure", "number", "metric", "sheet", "margin", "报表", "表格", "数据", "统计", "业绩", "分析"],
};

const plain = (s: string) => ` ${s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ")} `;

/** Les logiciels qui répondent à la phrase, du plus proche au moins proche. Vide si aucun : tout reste à inventer. */
export function match(sentence: string): Known[] {
  const s = plain(sentence);
  return (Object.keys(STEMS) as Known[])
    .map((scene) => ({ scene, at: STEMS[scene].map((stem) => s.indexOf(stem)).filter((i) => i >= 0) }))
    .filter((m) => m.at.length > 0)
    // À nombre de mots égal, ce qui est dit en premier passe devant.
    .sort((a, b) => b.at.length - a.at.length || Math.min(...a.at) - Math.min(...b.at))
    .map((m) => m.scene);
}

/** Les questions auxquelles la barre répond elle-même. */
export const ANSWERS = ["how", "price", "time", "data", "tools", "leave"] as const;
export type Answer = (typeof ANSWERS)[number];
const ASKS: Record<Answer, string[]> = {
  price: ["combien ca", "how much", "cout", "prix", "tarif", "cher", "budget", "abonnement", "payer", "cost", "price", "pricing", "expensive", "subscription", "多少钱", "费用", "价格", "收费"],
  time: ["combien de temps", "delai", "duree", "rapid", "how long", "how fast", "timeline", "多久", "多长时间", "时间"],
  data: ["donnee", "securi", "rgpd", "confiden", "heberg", "data", "secur", "gdpr", "privacy", "hosted", "数据", "安全", "隐私"],
  tools: ["mes outils", "outils actuels", "connect", "integr", "compatible", "logiciel actuel", "my tools", "current tools", "工具", "对接", "集成"],
  leave: ["arret", "resili", "partir", "quitt", "engagement", "code source", "stop", "leave", "cancel", "exit", "lock-in", "终止", "取消", "停止"],
  how: ["comment ca", "marche", "fonctionn", "etapes", "methode", "process", "audit", "how does", "how do you", "steps", "如何进行", "怎么", "流程", "方法"],
};
const QUESTION = /[?？]|^ (combien|comment|quel|quelle|quels|est ce|et si|c est|vous|how|what|when|do you|is it|can i|多|怎|如何)/;

/** Une question sur nous (prix, délai, données…) ? Sinon, c'est un besoin. */
export function question(sentence: string): Answer | null {
  const s = plain(sentence.replace(/est-\u2060?ce/g, "est ce"));
  const short = s.trim().split(/\s+/).length <= 2;
  if (!short && !QUESTION.test(s)) return null;
  // « combien de temps » parle de délai, pas de prix : les expressions les plus longues d'abord.
  const hits = ANSWERS.map((key) => ({ key, n: Math.max(0, ...ASKS[key].filter((w) => s.includes(w)).map((w) => w.length)) })).filter((h) => h.n > 0);
  hits.sort((a, b) => b.n - a.n);
  return hits[0]?.key ?? null;
}

/** « voir vos réalisations », « des exemples »… */
export const wantsWork = (sentence: string) => /(realisation|exemple|portfolio|vos projets|vos clients|references|your work|examples|case stud|案例|作品)/.test(plain(sentence));

/** Le projet dont la fiche partage le plus de mots avec la phrase ; ce qu'il est compte plus que sa présentation. */
export function nearest(sentence: string, cards: { slug: string; what: string; text: string }[]): string | null {
  const words = [...new Set(plain(sentence).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 5 || /\p{Script=Han}{2,}/u.test(w)))].map((w) => (/\p{Script=Han}/u.test(w) ? w : w.slice(0, 7)));
  const scored = cards.map((c) => { const t = plain(c.text), what = plain(c.what); return { slug: c.slug, n: words.reduce((n, w) => n + (what.includes(w) ? 3 : t.includes(w) ? 1 : 0), 0) }; }).sort((a, b) => b.n - a.n);
  return scored[0] && scored[0].n > 0 ? scored[0].slug : null;
}
