/* oxlint-disable relay/must-colocate-fragment-spreads -- It spreads a step of a row shape that a mapper in another
 * module reads (`readInlineData`), or a fragment the page reads. Nothing in this module renders it. */
'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { Environment } from 'relay-runtime';
import type { usePolicyPickerBulkAssignableQuery as AssignableQueryType } from '@/__generated__/usePolicyPickerBulkAssignableQuery.graphql';
import type { usePolicyPickerBulkAssignedQuery as AssignedQueryType } from '@/__generated__/usePolicyPickerBulkAssignedQuery.graphql';
import type { RelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { type PolicyDevice, toPolicyDevices } from './policy-device';
import type { PolicyDeviceSelection } from './use-policy-device-selection';

/** Every device the policy can take, from other policies too, under the search and filters: what Add All picks. */
const assignableQuery = graphql`
  query usePolicyPickerBulkAssignableQuery(
    $forPolicyId: ID
    $filter: DeviceFilterInput
    $search: String
    $first: Int!
    $after: String
  ) {
    osUpdatePolicyAssignableDevices(
      withDevicesOfOtherPolicies: true
      policyId: $forPolicyId
      filter: $filter
      search: $search
      first: $first
      after: $after
    ) {
      edges {
        node {
          ...policyDevice_machine
          ...deviceSelectorFields_machine
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

/** Every device the stored policy names under the picker's search and filters: what Remove All drops. */
const assignedQuery = graphql`
  query usePolicyPickerBulkAssignedQuery(
    $policyId: ID!
    $filter: DeviceFilterInput
    $search: String
    $first: Int!
    $after: String
  ) {
    osUpdatePolicy(id: $policyId) {
      assignedDevices(filter: $filter, search: $search, first: $first, after: $after) {
        edges {
          node {
            ...policyDevice_machine
            ...deviceSelectorFields_machine
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`;

/**
 * Devices per request of Add All / Remove All. The form writes `machineIds` whole and shows every pick, so the
 * narrowing's devices are read in full, but in bounded pages: one request sized by the narrowing's count grows with
 * the fleet. (`allAssignableDevices` of the save adds them on the server, but has no Remove All twin and leaves no
 * single pick to take back.)
 */
const BULK_PAGE_SIZE = 200;

interface PolicyPickerBulkOptions {
  policyId: string | null;
  selection: PolicyDeviceSelection;
  filter: RelayDeviceFilter | null;
  search: string | null;
}

/** One page of the narrowing's devices and where the next one starts; null `next` = that was the last. */
type ReadPage = (after: string | null) => Promise<{ devices: PolicyDevice[]; next: string | null }>;

interface DevicePage {
  readonly edges: Parameters<typeof toPolicyDevices>[0];
  readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null | undefined };
}

function toPage(connection: DevicePage | null | undefined): { devices: PolicyDevice[]; next: string | null } {
  const next = connection?.pageInfo.hasNextPage ? (connection.pageInfo.endCursor ?? null) : null;
  return { devices: toPolicyDevices(connection?.edges), next };
}

/** Reads page after page until the server says there is no next one. */
async function readAll(readPage: ReadPage): Promise<PolicyDevice[]> {
  const devices: PolicyDevice[] = [];
  let after: string | null = null;
  do {
    const page = await readPage(after);
    devices.push(...page.devices);
    after = page.next;
  } while (after);
  return devices;
}

/**
 * Add All Devices and Remove All, as picks of the form like a single +/−: the server answers which devices the
 * search and filters cover (all of them, not the page in hand), and the form picks or drops those.
 */
export function usePolicyPickerBulk({ policyId, selection, filter, search }: PolicyPickerBulkOptions) {
  const { toast } = useToast();
  const environment: Environment = useRelayEnvironment();
  const [busy, setBusy] = useState(false);

  const run = (readPage: ReadPage, apply: (devices: PolicyDevice[]) => void) => {
    setBusy(true);
    readAll(readPage)
      .then(apply)
      .catch((error: unknown) => {
        toast({
          title: "Couldn't read the devices",
          description: getRelayErrorMessage(error, 'Failed to read the devices'),
          variant: 'destructive',
        });
      })
      .finally(() => setBusy(false));
  };

  /** `count`: how many the server counts under the narrowing; `alsoShown`: the picks shown beside its rows. */
  const addAll = (count: number, alsoShown: readonly PolicyDevice[]) => {
    if (count === 0) {
      selection.add(alsoShown);
      return;
    }
    const readPage: ReadPage = async after => {
      const variables = { forPolicyId: policyId, filter, search, first: BULK_PAGE_SIZE, after };
      const data = await fetchQuery<AssignableQueryType>(environment, assignableQuery, variables).toPromise();
      return toPage(data?.osUpdatePolicyAssignableDevices);
    };
    run(readPage, devices => selection.add([...alsoShown, ...devices]));
  };

  const removeAll = (count: number, alsoShown: readonly PolicyDevice[]) => {
    if (!policyId || count === 0) {
      selection.remove(alsoShown);
      return;
    }
    const readPage: ReadPage = async after => {
      const variables = { policyId, filter, search, first: BULK_PAGE_SIZE, after };
      const data = await fetchQuery<AssignedQueryType>(environment, assignedQuery, variables).toPromise();
      return toPage(data?.osUpdatePolicy?.assignedDevices);
    };
    run(readPage, devices => selection.remove([...alsoShown, ...devices]));
  };

  return { busy, addAll, removeAll };
}
