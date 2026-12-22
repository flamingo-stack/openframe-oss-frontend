'use client';

import { graphql } from 'react-relay';
import type { useOpenIncidentMembersQuery as UseOpenIncidentMembersQueryType } from '@/__generated__/useOpenIncidentMembersQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { OPEN_INSIGHT_STATUSES } from './incident-group-transitions';
import { type IncidentGroupMember, toIncidentGroupMember } from './insight-group-member-fields';

/** The most the API pages at once: the resolve dialog lists this many open devices to choose from. */
const OPEN_MEMBERS_PAGE_SIZE = 100;

/**
 * The devices still open in a grouped incident, oldest first: the state line asks whether the check has come back
 * clean on all of them, and the resolve dialog lists them to choose from. Both read the same operation with the same
 * variables, so Relay sends it once.
 */
const useOpenIncidentMembersQuery = graphql`
  query useOpenIncidentMembersQuery($groupId: String!, $statuses: [InsightStatus!]!, $first: Int!) {
    insights(
      filter: { insightGroupIds: [$groupId], statuses: $statuses }
      sort: { field: DETECTED_AT, direction: ASC }
      first: $first
    ) {
      edges {
        node {
          ...insightGroupMemberFields_insight
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

export interface OpenIncidentMembers {
  members: IncidentGroupMember[];
  /** More open devices than one page holds: `members` is not all of them. */
  truncated: boolean;
}

/** `insightGroupId` is the RAW group id: the insight filter takes it. */
export function useOpenIncidentMembers(insightGroupId: string): OpenIncidentMembers {
  const retryKey = useRetryKey();
  // A resolve marks the incidents lists changed: a device it resolved leaves the open ones.
  const changed = useListRefreshEpoch('insights');
  const { insights } = useStoreAndNetworkQuery<UseOpenIncidentMembersQueryType>(
    useOpenIncidentMembersQuery,
    { groupId: insightGroupId, statuses: OPEN_INSIGHT_STATUSES, first: OPEN_MEMBERS_PAGE_SIZE },
    { fetchKey: `${retryKey}:${changed}` },
  );
  return {
    members: insights.edges.map(edge => toIncidentGroupMember(edge.node)),
    truncated: insights.pageInfo.hasNextPage,
  };
}
