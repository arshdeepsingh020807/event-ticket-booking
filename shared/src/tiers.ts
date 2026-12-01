/** A pricing rule: whole section, or only the listed rows. Later rules override earlier ones. */
export interface TierRule {
  sectionId: number;
  tierName: string;
  rows?: string[] | undefined;
}

/** The tier a seat ends up in, or undefined when no rule covers it. Shared so the admin preview matches the server. */
export function resolveTier(sectionId: number, row: string, rules: readonly TierRule[]): string | undefined {
  let tier: string | undefined;
  for (const r of rules)
    if (r.sectionId === sectionId && (!r.rows || r.rows.includes(row))) tier = r.tierName;
  return tier;
}
