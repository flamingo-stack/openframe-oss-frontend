'use client';

import { graphql } from 'react-relay';
import type { useIncidentGroupCustomersQuery } from '@/__generated__/useIncidentGroupCustomersQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import type { InsightStatus } from '@/generated/schema-enums';
import type { FilterOption } from '@/lib/filter-utils';

/**
 * The customers with a finding in the given statuses. The group API has no facets; the findings' customer facet is the
 * nearest list of customers that have incidents there.
 */
const incidentGroupCustomersQuery = graphql`
  query useIncidentGroupCustomersQuery($filter: InsightFilter!, $list: Boolean!) {
    insightFilters(filter: $filter) @include(if: $list) {
      organizationIds {
        value
        label
      }
    }
  }
`;

/**
 * The customers the grouped list's Affected funnel offers, by name and with no count: a finding count is not an
 * incident count. None until they are read, and none asked for while `enabled` is off. Never suspends.
 */
export function useIncidentGroupCustomers(statuses: readonly InsightStatus[], enabled: boolean): FilterOption[] {
  const { data } = useNonSuspendingQuery<useIncidentGroupCustomersQuery>(
    incidentGroupCustomersQuery,
    { filter: { statuses: [...statuses] }, list: true },
    enabled,
  );
  return (data.insightFilters?.organizationIds ?? [])
    .map(option => ({ id: option.value, label: option.label, value: option.value }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
