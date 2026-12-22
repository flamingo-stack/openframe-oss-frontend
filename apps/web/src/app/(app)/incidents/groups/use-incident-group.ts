'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useIncidentGroupSourceQuery as UseIncidentGroupSourceQueryType } from '@/__generated__/useIncidentGroupSourceQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useIncidentSource } from '../hooks/use-incidents-gate';
import { type IncidentGroup, toIncidentGroup } from './insight-group-fields';
import { toIncidentSource } from './insight-group-row-fields';

/**
 * `insightGroup(id:)` errors (rather than returning null) for an unknown id, so a bad id lands in the
 * page's error boundary.
 */
const useIncidentGroupQuery = graphql`
  query useIncidentGroupQuery($id: ID!) {
    insightGroup(id: $id) {
      ...insightGroupFields_insightGroup
    }
  }
`;

/**
 * {@link useIncidentGroupQuery} with what opened the incident: only while `incident-source` is on. A backend before
 * that field refuses the whole document, so it is never in the one above.
 */
const useIncidentGroupSourceQuery = graphql`
  query useIncidentGroupSourceQuery($id: ID!) {
    insightGroup(id: $id) {
      ...insightGroupFields_insightGroup
      ...insightGroupRowFields_source
    }
  }
`;

/**
 * The details page's incident, for every island that draws it. One place for the operation, the variables and fetch
 * policy, so Relay dedupes the islands into one request; the shared `useRetryKey` keeps Retry from
 * replaying a retained rejection in a sibling.
 */
export function useIncidentGroup(groupId: string): IncidentGroup {
  const retryKey = useRetryKey();
  const withSource = useIncidentSource();
  // Typed as the larger operation: the smaller one has no source, so it is read only under `withSource`.
  const { insightGroup } = useLazyLoadQuery<UseIncidentGroupSourceQueryType>(
    withSource ? useIncidentGroupSourceQuery : useIncidentGroupQuery,
    { id: groupId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const group = toIncidentGroup(insightGroup);
  return withSource ? { ...group, source: toIncidentSource(insightGroup) } : group;
}
