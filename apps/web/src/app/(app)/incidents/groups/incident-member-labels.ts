import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { InsightStatus } from '@/generated/schema-enums';
import type { IncidentMemberState } from './insight-group-member-fields';

export const MEMBER_STATE_LABELS: Record<IncidentMemberState, string> = {
  OPEN: 'Open',
  CLEARED: 'Cleared',
  RESOLVED: 'Resolved',
  ARCHIVED: 'Archived',
};

export const MEMBER_STATE_VARIANT: Record<IncidentMemberState, NonNullable<TagProps['variant']>> = {
  OPEN: 'primary',
  CLEARED: 'outline',
  RESOLVED: 'success',
  ARCHIVED: 'grey',
};

/**
 * The Affected table's Status funnel: what the insight filter can narrow by. Cleared is an open device whose check
 * came back clean, which the filter cannot ask for, so it is listed under Open.
 */
export const MEMBER_STATUS_FILTERS = {
  OPEN: { label: 'Open', statuses: [InsightStatus.NEW, InsightStatus.ACKNOWLEDGED, InsightStatus.SNOOZED] },
  RESOLVED: { label: 'Resolved', statuses: [InsightStatus.RESOLVED, InsightStatus.ARCHIVED] },
} as const satisfies Record<string, { label: string; statuses: readonly InsightStatus[] }>;

export type MemberStatusFilter = keyof typeof MEMBER_STATUS_FILTERS;

export function isMemberStatusFilter(value: string): value is MemberStatusFilter {
  return value in MEMBER_STATUS_FILTERS;
}
