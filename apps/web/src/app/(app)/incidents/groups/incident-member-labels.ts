import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type { incidentMemberLabels_statusFacet$key } from '@/__generated__/incidentMemberLabels_statusFacet.graphql';
import { InsightStatus } from '@/generated/schema-enums';
import type { FilterOption } from '@/lib/filter-utils';
import { OPEN_INSIGHT_STATUSES } from './incident-group-transitions';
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
  OPEN: { label: 'Open', statuses: OPEN_INSIGHT_STATUSES },
  RESOLVED: { label: 'Resolved', statuses: [InsightStatus.RESOLVED, InsightStatus.ARCHIVED] },
} as const satisfies Record<string, { label: string; statuses: readonly InsightStatus[] }>;

export type MemberStatusFilter = keyof typeof MEMBER_STATUS_FILTERS;

export function isMemberStatusFilter(value: string): value is MemberStatusFilter {
  return Object.hasOwn(MEMBER_STATUS_FILTERS, value);
}

/** A funnel's option with how many findings it would list. */
export type CountedOption = FilterOption & { count: number };
export type MemberStatusOption = CountedOption;

/**
 * One entry of the findings' status facet (`insightFilters.statuses`). The device tab and the Affected table spread it
 * and hand the entries to `memberStatusOptions`, so the fields are selected beside the function that reads them.
 */
const incidentMemberLabelsStatusFacetFragment = graphql`
  fragment incidentMemberLabels_statusFacet on InsightFilterOption @inline {
    value
    count
  }
`;

/** The Status funnel's options, each counted from the findings' status facet. */
export function memberStatusOptions(refs: ReadonlyArray<incidentMemberLabels_statusFacet$key>): MemberStatusOption[] {
  const facet = refs.map(ref => readInlineData(incidentMemberLabelsStatusFacetFragment, ref));
  return (Object.keys(MEMBER_STATUS_FILTERS) as MemberStatusFilter[]).map(key => {
    const statuses: readonly string[] = MEMBER_STATUS_FILTERS[key].statuses;
    return {
      id: key,
      label: MEMBER_STATUS_FILTERS[key].label,
      value: key,
      count: facet.filter(entry => statuses.includes(entry.value)).reduce((sum, entry) => sum + entry.count, 0),
    };
  });
}
