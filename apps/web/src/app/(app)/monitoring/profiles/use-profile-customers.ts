'use client';

import { useMemo } from 'react';
import { graphql } from 'react-relay';
import type { useProfileCustomersDeviceCountsQuery } from '@/__generated__/useProfileCustomersDeviceCountsQuery.graphql';
import type { useProfileCustomersQuery } from '@/__generated__/useProfileCustomersQuery.graphql';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { getFullImageUrl } from '@/lib/image-url';
import { ensureGlobalIdForType } from '@/lib/relay-id';

const customersQuery = graphql`
  query useProfileCustomersQuery($ids: [ID!]!, $list: Boolean!) {
    nodes(ids: $ids) @include(if: $list) {
      __typename
      ... on Organization {
        organizationId
        name
        image {
          imageUrl
          hash
        }
      }
    }
  }
`;

const deviceCountsQuery = graphql`
  query useProfileCustomersDeviceCountsQuery($ids: [ID!]!, $list: Boolean!) {
    nodes(ids: $ids) @include(if: $list) {
      __typename
      ... on Organization {
        organizationId
        windowsMdmEnrolledDeviceCount
      }
    }
  }
`;

/** The customers' global ids, once each and in one order, so the same set is one request. */
function customerIds(organizationIds: readonly string[]): string[] {
  return [...new Set(organizationIds)].sort().map(id => ensureGlobalIdForType('Organization', id));
}

/**
 * The names and logos of these customers, for the list's filter and a profile's customers (options of lib pickers,
 * which take plain props). Empty while they are read.
 */
export function useProfileCustomers(organizationIds: readonly string[]) {
  const ids = customerIds(organizationIds);
  const { data, isLoading } = useNonSuspendingQuery<useProfileCustomersQuery>(
    customersQuery,
    { ids, list: true },
    ids.length > 0,
  );
  // Memoized for its identity: the profiles list keys its rows on it.
  const options = useMemo<AvatarOption[]>(
    () =>
      (data.nodes ?? []).flatMap(node =>
        node?.__typename === 'Organization'
          ? [
              {
                label: node.name,
                value: node.organizationId,
                imageUrl: getFullImageUrl(node.image?.imageUrl, node.image?.hash),
              },
            ]
          : [],
      ),
    [data],
  );
  return { options, isLoading };
}

/** Each customer's Windows devices in MDM, by customer id; a customer whose count is unknown is left out. */
export function useProfileCustomerDeviceCounts(organizationIds: readonly string[]) {
  const ids = customerIds(organizationIds);
  const { data } = useNonSuspendingQuery<useProfileCustomersDeviceCountsQuery>(
    deviceCountsQuery,
    { ids, list: true },
    ids.length > 0,
  );
  return new Map(
    (data.nodes ?? []).flatMap(node =>
      node?.__typename === 'Organization' && node.windowsMdmEnrolledDeviceCount != null
        ? [[node.organizationId, node.windowsMdmEnrolledDeviceCount] as const]
        : [],
    ),
  );
}
