import type { Scene } from "./stage";

/**
 * De la phrase du visiteur aux logiciels qui y répondent : des racines de mots, dans les trois langues à la fois
 * (on écrit souvent dans une autre langue que celle de la page). Tout se passe dans le navigateur : la phrase n'est
 * envoyée nulle part tant que le visiteur ne la partage pas lui-même.
 */
const STEMS: Record<Exclude<Scene, "you">, string[]> = {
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
export function match(sentence: string): Exclude<Scene, "you">[] {
  const s = plain(sentence);
  return (Object.keys(STEMS) as Exclude<Scene, "you">[])
    .map((scene) => ({ scene, at: STEMS[scene].map((stem) => s.indexOf(stem)).filter((i) => i >= 0) }))
    .filter((m) => m.at.length > 0)
    // À nombre de mots égal, ce qui est dit en premier passe devant.
    .sort((a, b) => b.at.length - a.at.length || Math.min(...a.at) - Math.min(...b.at))
    .map((m) => m.scene);
}
