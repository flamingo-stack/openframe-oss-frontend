/* oxlint-disable relay/must-colocate-fragment-spreads -- It spreads a step of a row shape that a mapper in another
 * module reads (`readInlineData`), or a fragment the page reads. Nothing in this module renders it. */
'use client';

import type { DeviceFilterInput } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { CursorPageInfo, CursorPagerVariables } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useDevicesQuery as UseDevicesQueryType } from '@/__generated__/useDevicesQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import type { Device } from '../types/device.types';
import { directoryListedMachineToDevice } from '../utils/device-directory-transform';
import { useDeviceEpoch } from '../utils/device-refresh';
import type { DeviceListSort } from '../utils/outdated-client-list';

/**
 * One page of the Devices list — the Devices page, the customer devices tab and the Trash — with its USER and
 * SOURCES cells, so only while `tenant-management-v2` is on: off, the panel reads `useDevicesV1`.
 *
 * One page per request, its cursor in the URL (no `@connection`: a cursor from a link must read exactly its page). It
 * declares all four page arguments: in SaaS mode the list pages back on the server (`last` / `before`); on the OSS
 * tenant the pager never sets them (`PAGED_LISTS.devices`).
 *
 * Ordering is connectivity DESC (online first) unless the address asks for outdated clients first
 * (`?sort=clientOutdated`, see `parseDeviceListSort`): the cursor belongs to its order, so a sort change drops it.
 *
 * `unreadNotificationCount` and `clientOutdated` are selected beside the shared fragment, not in it: only this list
 * draws a row's unread count and OUTDATED tag, and the pickers on the same fragment should not pay for them.
 * `deviceDirectoryFields_machine` sits beside it for a harder reason: its fields exist only in the
 * `tenant-management-v2` schema, so this list runs only while that flag is on.
 */
export const useDevicesQuery = graphql`
  query useDevicesQuery(
    $filter: DeviceFilterInput
    $search: String
    $sort: SortInput!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    devices(filter: $filter, search: $search, sort: $sort, first: $first, after: $after, last: $last, before: $before) {
      filteredCount
      edges {
        node {
          ...deviceFields_machine
          ...deviceDirectoryFields_machine
          unreadNotificationCount
          clientOutdated
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

/** One page of the list, as it came back. */
export interface UseDevicesResult {
  devices: Device[];
  /** The server's total for the current narrowing: "21–40 of N". */
  filteredCount: number;
  pageInfo: CursorPageInfo;
  /** Edges on the page as it came back (the pager's stale check: an empty page 2+ drops the cursor). */
  rowCount: number;
  /** Read the page on screen again from the network, silently: the auto-refresh tick. */
  refetch: () => Promise<void>;
}

/**
 * **Suspends** on first load and on any change of its variables. The panel passes DEFERRED filters, search, sort and
 * page, so a change is a transition: the page on screen stays (dimmed) while the next one loads.
 *
 * A device mutation bumps the device epoch (`device-refresh.ts`), part of this query's `fetchKey`: the page on screen
 * is read again, never patched in place. A page 2+ an edit emptied drops to page 1 (the pager's stale check). The other
 * part is the panel boundary's key, new on every visit and every Retry (see `useRetryKey`).
 */
export function useDevices(
  filters: DeviceFilterInput,
  search: string,
  sort: DeviceListSort,
  page: CursorPagerVariables,
): UseDevicesResult {
  const fetchKey = `${useDeviceEpoch()}-${useRetryKey()}`;
  const variables = { filter: toRelayDeviceFilter(filters), search: search || null, sort, ...page };
  const data = useLazyLoadQuery<UseDevicesQueryType>(useDevicesQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<UseDevicesQueryType>(useDevicesQuery, variables);

  const { edges, pageInfo, filteredCount } = data.devices;
  // The list's own fields are read here, beside the query that selects them, and handed to the row's mapper.
  const devices = useMemo(
    () =>
      edges.map(({ node }) =>
        directoryListedMachineToDevice(node, {
          unreadNotificationCount: node.unreadNotificationCount,
          clientOutdated: node.clientOutdated,
        }),
      ),
    [edges],
  );

  return { devices, filteredCount, pageInfo, rowCount: edges.length, refetch };
}
