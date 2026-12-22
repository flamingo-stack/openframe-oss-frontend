'use client';

import { graphql } from 'react-relay';
import type { useIncidentLeadQuery as UseIncidentLeadQueryType } from '@/__generated__/useIncidentLeadQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { type IncidentGroupMember, toIncidentGroupMember } from './insight-group-member-fields';

/**
 * The device that opened the incident: what the check looks for, how often it runs, the threshold it measured against
 * and where that was set. Every device of an incident runs the same check; a device whose threshold is set apart shows
 * its own in the Affected table. Create Ticket files the ticket from this finding, linked to the whole incident.
 */
const useIncidentLeadQuery = graphql`
  query useIncidentLeadQuery($groupId: String!) {
    insights(filter: { insightGroupIds: [$groupId] }, sort: { field: DETECTED_AT, direction: ASC }, first: 1) {
      edges {
        node {
          description
          interval
          ...insightGroupMemberFields_insight
        }
      }
    }
  }
`;

export interface IncidentLead {
  member: IncidentGroupMember;
  description: string | null;
  interval: number | null;
}

/** `insightGroupId` is the RAW group id. Null for an incident whose findings are all gone. */
export function useIncidentLead(insightGroupId: string): IncidentLead | null {
  const retryKey = useRetryKey();
  const { insights } = useStoreAndNetworkQuery<UseIncidentLeadQueryType>(
    useIncidentLeadQuery,
    { groupId: insightGroupId },
    { fetchKey: retryKey },
  );
  const node = insights.edges[0]?.node;
  if (!node) return null;
  return {
    member: toIncidentGroupMember(node),
    description: node.description ?? null,
    interval: node.interval ?? null,
  };
}
