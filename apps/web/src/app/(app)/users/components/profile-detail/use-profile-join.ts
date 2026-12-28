'use client';

import { graphql } from 'react-relay';
import type { useProfileJoinQuery as UseProfileJoinQueryType } from '@/__generated__/useProfileJoinQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { latestJoin } from '../link-accounts/join-presentation';

/**
 * The latest join into a profile (F137; CONTRACT.md 0.12 §2: the latest PROFILES_JOINED row of
 * accessChanges(profileId), no field of its own). A folded id reads as the kept profile, so the rows of every profile
 * joined into this one are among them.
 *
 * TODO(BE, not asked): accessChanges has no action filter, so only the newest rows are read; a join older than them is
 * not shown.
 */
const JOIN_ROWS = 50;

// `personId`, not `profileId`: the gateway's WAF answers 502 to variables holding a `profileId` key.
const useProfileJoinQuery = graphql`
  query useProfileJoinQuery($personId: ID!, $first: Int!, $list: Boolean!) {
    accessChanges(profileId: $personId, first: $first) @include(if: $list) {
      edges {
        node {
          id
          at
          action
          actor {
            firstName
            lastName
            email
          }
          details {
            key
            value
          }
        }
      }
    }
  }
`;

/**
 * Null while it is read, for a person never joined and when it cannot be read: most people were never joined, so no
 * room is held for it, and the card stands without it.
 */
export function useProfileJoin(personId: string): ReturnType<typeof latestJoin> {
  const { data } = useNonSuspendingQuery<UseProfileJoinQueryType>(
    useProfileJoinQuery,
    { personId, first: JOIN_ROWS, list: true },
    true,
    'store-and-network',
  );
  return latestJoin((data.accessChanges?.edges ?? []).map(edge => edge.node));
}
