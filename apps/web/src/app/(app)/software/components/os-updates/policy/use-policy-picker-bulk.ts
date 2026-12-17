'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { usePolicyPickerBulkAssignableQuery as AssignableQueryType } from '@/__generated__/usePolicyPickerBulkAssignableQuery.graphql';
import type { usePolicyPickerBulkAssignedQuery as AssignedQueryType } from '@/__generated__/usePolicyPickerBulkAssignedQuery.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { toDevices } from '@/app/components/shared/device-selector/picker-narrowing';
import type { RelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import type { PolicyDeviceSelection } from './use-policy-device-selection';

/** Every device a policy can take under the picker's search and filters: what Add All Devices picks. */
const assignableQuery = graphql`
  query usePolicyPickerBulkAssignableQuery($filter: DeviceFilterInput, $search: String, $first: Int!) {
    osUpdatePolicyAssignableDevices(filter: $filter, search: $search, first: $first) {
      edges {
        node {
          ...deviceSelectorFields_machine
        }
      }
    }
  }
`;

/** Every device the stored policy names under the picker's search and filters: what Remove All drops. */
const assignedQuery = graphql`
  query usePolicyPickerBulkAssignedQuery($policyId: ID!, $filter: DeviceFilterInput, $search: String, $first: Int!) {
    osUpdatePolicy(id: $policyId) {
      assignedDevices(filter: $filter, search: $search, first: $first) {
        edges {
          node {
            ...deviceSelectorFields_machine
          }
        }
      }
    }
  }
`;

interface PolicyPickerBulkOptions {
  policyId: string | null;
  selection: PolicyDeviceSelection;
  filter: RelayDeviceFilter | null;
  search: string | null;
}

/**
 * Add All Devices and Remove All, as picks of the form like a single +/−: the server answers which devices the
 * search and filters cover (all of them, not the page in hand), and the form picks or drops those.
 */
export function usePolicyPickerBulk({ policyId, selection, filter, search }: PolicyPickerBulkOptions) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const [busy, setBusy] = useState(false);

  const failed = (error: unknown) => {
    setBusy(false);
    toast({
      title: "Couldn't read the devices",
      description: getRelayErrorMessage(error, 'Failed to read the devices'),
      variant: 'destructive',
    });
  };

  /** `count`: how many the server counts under the narrowing; `alsoShown`: the picks shown beside its rows. */
  const addAll = (count: number, alsoShown: readonly Device[]) => {
    if (count === 0) {
      selection.add(alsoShown);
      return;
    }
    setBusy(true);
    fetchQuery<AssignableQueryType>(environment, assignableQuery, { filter, search, first: count }).subscribe({
      next: data => {
        setBusy(false);
        selection.add([...alsoShown, ...toDevices(data.osUpdatePolicyAssignableDevices.edges)]);
      },
      error: failed,
    });
  };

  const removeAll = (count: number, alsoShown: readonly Device[]) => {
    if (!policyId || count === 0) {
      selection.remove(alsoShown);
      return;
    }
    setBusy(true);
    fetchQuery<AssignedQueryType>(environment, assignedQuery, { policyId, filter, search, first: count }).subscribe({
      next: data => {
        setBusy(false);
        selection.remove([...alsoShown, ...toDevices(data.osUpdatePolicy?.assignedDevices.edges)]);
      },
      error: failed,
    });
  };

  return { busy, addAll, removeAll };
}
