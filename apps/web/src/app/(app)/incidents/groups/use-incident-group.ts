'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useIncidentGroupQuery as UseIncidentGroupQueryType } from '@/__generated__/useIncidentGroupQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { type IncidentGroup, toIncidentGroup } from './insight-group-fields';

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
 * The details page's incident, for every island that draws it. One place for the variables and fetch
 * policy, so Relay dedupes the islands into one request; the shared `useRetryKey` keeps Retry from
 * replaying a retained rejection in a sibling.
 */
export function useIncidentGroup(groupId: string): IncidentGroup {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<UseIncidentGroupQueryType>(
    useIncidentGroupQuery,
    { id: groupId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return toIncidentGroup(data.insightGroup);
}
