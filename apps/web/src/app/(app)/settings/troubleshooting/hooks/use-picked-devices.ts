'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql } from 'react-relay';
import type { usePickedDevicesQuery as UsePickedDevicesQueryType } from '@/__generated__/usePickedDevicesQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { ensureGlobalIdForType } from '@/lib/relay-id';

const usePickedDevicesQuery = graphql`
  query usePickedDevicesQuery($ids: [ID!]!, $list: Boolean!) {
    nodes(ids: $ids) @include(if: $list) {
      __typename
      ... on Machine {
        machineId
        nickname
        displayName
        hostname
      }
    }
  }
`;

/**
 * The names of these devices (raw machine ids), in one request: a link carries ids only, and the device picker lists
 * one page of the fleet. A device the API does not know is left out; empty while they are read.
 */
export function usePickedDevices(machineIds: readonly string[]) {
  // Once each and in one order, so the same set is one request.
  const ids = [...new Set(machineIds)].sort().map(id => ensureGlobalIdForType('Machine', id));
  const { data, isLoading } = useNonSuspendingQuery<UsePickedDevicesQueryType>(
    usePickedDevicesQuery,
    { ids, list: true },
    ids.length > 0,
  );
  const options = (data.nodes ?? []).flatMap<AutocompleteOption>(node =>
    node?.__typename === 'Machine' ? [{ value: node.machineId, label: getDeviceName(node) || node.machineId }] : [],
  );
  return { options, isLoading };
}
