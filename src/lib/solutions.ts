/** Clés des besoins (étiquettes et filtre des réalisations) : la même liste que le portail (src/config/showcase.ts). */
export const SOLUTION_KEYS = ["emails", "leads", "chatbots", "crm", "social", "documents", "reporting", "recruitment"] as const;
export type SolutionKey = (typeof SOLUTION_KEYS)[number];
