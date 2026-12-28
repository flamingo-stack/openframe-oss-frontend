import { decodeGlobalId, toGlobalId } from '@/lib/relay-id';

/** The Relay typename of a grouped incident: its opaque id is `InsightGroup:<raw id>`. */
export const INSIGHT_GROUP_TYPENAME = 'InsightGroup';

/** The details route's id names a grouped incident (`InsightGroup.id`), not a finding (`Insight.id`). */
export function isInsightGroupId(id: string): boolean {
  return decodeGlobalId(id)?.typename === INSIGHT_GROUP_TYPENAME;
}

/** The opaque id of a finding's group, from the raw id the finding carries (`Insight.insightGroupId`). */
export function insightGroupGlobalId(insightGroupId: string): string {
  return toGlobalId(INSIGHT_GROUP_TYPENAME, insightGroupId);
}
