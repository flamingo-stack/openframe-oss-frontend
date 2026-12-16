'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useOpenIncidentMembersQuery as UseOpenIncidentMembersQueryType } from '@/__generated__/useOpenIncidentMembersQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { type IncidentGroupMember, toIncidentGroupMember } from './insight-group-member-fields';

/** The most the API pages at once: the resolve dialog lists this many open devices to choose from. */
const OPEN_MEMBERS_PAGE_SIZE = 100;

/**
 * The devices still open in a grouped incident, oldest first: the state line asks whether the check has come back
 * clean on all of them, and the resolve dialog lists them to choose from. Both read the same operation with the same
 * variables, so Relay sends it once.
 */
const useOpenIncidentMembersQuery = graphql`
  query useOpenIncidentMembersQuery($groupId: String!, $first: Int!) {
    insights(
      filter: { insightGroupIds: [$groupId], statuses: [NEW, ACKNOWLEDGED, SNOOZED] }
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
  const { insights } = useLazyLoadQuery<UseOpenIncidentMembersQueryType>(
    useOpenIncidentMembersQuery,
    { groupId: insightGroupId, first: OPEN_MEMBERS_PAGE_SIZE },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return {
    members: insights.edges.map(edge => toIncidentGroupMember(edge.node)),
    truncated: insights.pageInfo.hasNextPage,
  };
}
