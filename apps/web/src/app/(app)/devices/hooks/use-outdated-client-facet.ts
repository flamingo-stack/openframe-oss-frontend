'use client';

import type { DeviceFilterInput, DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useMemo } from 'react';
import type { outdatedClientCountRelayQuery } from '@/__generated__/outdatedClientCountRelayQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { outdatedClientCountRelayQuery as query } from '@/graphql/devices/outdated-client-count-relay';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';

/**
 * What the Agent version group counts, Outdated and Up to date, apart from `useDeviceFilters` (see
 * `outdatedClientCountRelayQuery` for why). Never suspends or throws, so the rows and the other funnels do not wait for
 * it.
 *
 * Until it answers, or if it fails, the group is offered only while one of its options is ticked (at 0), so the tick
 * can always be taken back; with none ticked there is nothing to offer yet. Like `useDirectoryFacets`, a device mutation
 * does not refresh it: the next narrowing or the store's expiry does.
 *
 * @param filters the list's `outdatedFacetFilters`: its narrowing without its own agent version pick.
 * @param selectedAgentVersion the Agent version ticks, as the address has them.
 * @param enabled off where the status funnel is hidden or offers no Managed (the Trash): nothing is asked.
 */
export function useOutdatedClientFacet(
  filters: DeviceFilterInput,
  selectedAgentVersion: readonly string[],
  enabled: boolean,
): Pick<DeviceFilters, 'clientOutdated'> {
  const { data } = useNonSuspendingQuery<outdatedClientCountRelayQuery>(
    query,
    { filter: toRelayDeviceFilter(filters), list: true },
    enabled,
  );
  const facet = enabled ? data.deviceFilters?.clientOutdated : undefined;
  const ticked = enabled && selectedAgentVersion.length > 0;

  // Memoized because a fresh copy per render rebuilds the table's column defs, as in `useDeviceFilters`.
  return useMemo(() => {
    if (facet) return { clientOutdated: facet.map(({ value, count }) => ({ value, count })) };
    // An empty facet still draws the group, every option at 0.
    return ticked ? { clientOutdated: [] } : {};
  }, [facet, ticked]);
}
