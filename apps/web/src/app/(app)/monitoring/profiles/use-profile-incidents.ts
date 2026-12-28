'use client';

import { graphql } from 'react-relay';
import type { useProfileIncidentsQuery } from '@/__generated__/useProfileIncidentsQuery.graphql';
import { ALL_INCIDENT_STATUSES } from '@/app/(app)/incidents/utils/incident-labels';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import type { Instant } from '@/lib/graphql-scalars';

const INCIDENTS_PER_READ = 100;

const incidentsQuery = graphql`
  query useProfileIncidentsQuery($machineIds: [String!]!, $statuses: [InsightStatus!]!, $first: Int!, $list: Boolean!) {
    insights(filter: { machineIds: $machineIds, kinds: [PROFILE_FAILED], statuses: $statuses }, first: $first)
      @include(if: $list) {
      edges {
        node {
          id
          insightId
          status
          detectedAt
        }
      }
    }
  }
`;

// The wire's status, a value this build may not know among them (the tag draws any).
export type ProfileIncident = { status: string; detectedAt: Instant };

/**
 * The status and age of the Profile failed incidents of these devices, by incident id: a result row names its incident
 * by id only, and draws it from inside a table cell. The map is keyed by both of an incident's ids, as a result row may
 * carry either. Empty while they are read.
 */
export function useProfileIncidents(machineIds: readonly string[]): ReadonlyMap<string, ProfileIncident> {
  const ids = [...new Set(machineIds)].sort();
  const { data } = useNonSuspendingQuery<useProfileIncidentsQuery>(
    incidentsQuery,
    // Every status: a row's incident id can outlive the incident's resolve until the device reports again.
    { machineIds: ids, statuses: [...ALL_INCIDENT_STATUSES], first: INCIDENTS_PER_READ, list: true },
    ids.length > 0,
  );
  return new Map(
    (data.insights?.edges ?? []).flatMap(({ node }): [string, ProfileIncident][] => {
      const incident = { status: node.status, detectedAt: node.detectedAt };
      return [
        [node.id, incident],
        [node.insightId, incident],
      ];
    }),
  );
}
