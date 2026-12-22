'use client';

import type { DeviceFilterInput, DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useMemo } from 'react';
import { graphql } from 'react-relay';
import type { useMdmFacetQuery } from '@/__generated__/useMdmFacetQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { useWindowsMdmGate } from '../mdm/hooks/use-windows-mdm-gate';

const mdmFacetQuery = graphql`
  query useMdmFacetQuery($filter: DeviceFilterInput, $list: Boolean!) {
    deviceFilters(filter: $filter) @include(if: $list) {
      mdmStatuses {
        value
        count
      }
    }
  }
`;

/**
 * What the MDM group counts, Locked and Wiped, apart from `useDeviceFilters` on purpose: `deviceFilters` is non-null,
 * so a failed facet, or a backend with no MDM schema (an OSS tenant's), would take every funnel in that document with it.
 * Never suspends or throws, so the rows and the other funnels do not wait for it.
 *
 * Until it answers, or if it fails, the group is offered only while one of its options is ticked (at 0), so the tick
 * can always be taken back. Like `useOutdatedClientFacet`, a device mutation does not refresh it: the next narrowing or
 * the store's expiry does.
 *
 * @param filters the list's filters. The server leaves the MDM pick out of its own counts.
 * @param selectedMdmStatuses the MDM ticks, as the list applies them.
 * @param offered the list's status funnel is shown and offers Managed (not the Trash's). Nothing is asked otherwise, nor
 * with `windows-mdm` off.
 */
export function useMdmFacet(
  filters: DeviceFilterInput,
  selectedMdmStatuses: readonly string[],
  offered: boolean,
): Pick<DeviceFilters, 'mdmStatuses'> {
  const enabled = useWindowsMdmGate() === 'on' && offered;
  const { data } = useNonSuspendingQuery<useMdmFacetQuery>(
    mdmFacetQuery,
    { filter: toRelayDeviceFilter(filters), list: true },
    enabled,
  );
  const facet = enabled ? data.deviceFilters?.mdmStatuses : undefined;
  const ticked = enabled && selectedMdmStatuses.length > 0;

  // Memoized because a fresh copy per render rebuilds the table's column defs, as in `useDeviceFilters`.
  return useMemo(() => {
    if (facet) return { mdmStatuses: facet.map(({ value, count }) => ({ value, count })) };
    // An empty facet still draws the group, every option at 0.
    return ticked ? { mdmStatuses: [] } : {};
  }, [facet, ticked]);
}
