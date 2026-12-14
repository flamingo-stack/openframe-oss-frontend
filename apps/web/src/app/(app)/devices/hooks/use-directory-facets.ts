'use client';

import type { DeviceFilterInput, DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useMemo } from 'react';
import { graphql } from 'react-relay';
import type { useDirectoryFacetsQuery } from '@/__generated__/useDirectoryFacetsQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { withScope, withSelected } from '@/lib/facet-options';

const directoryFacetsQuery = graphql`
  query useDirectoryFacetsQuery($filter: DeviceFilterInput, $list: Boolean!) {
    deviceFilters(filter: $filter) @include(if: $list) {
      directorySources {
        value
        count
      }
      userLinks {
        value
        count
      }
    }
  }
`;

/**
 * What the USER and SOURCES funnels offer, apart from `useDeviceFilters` on purpose. `deviceFilters` is non-null, so a
 * failed facet fails the whole document, and these two read Pinot columns that saas-shared applies on its own release:
 * in one document, a missing column took every funnel on the list and in the pickers with it.
 *
 * Never suspends or throws, so the rows and the other funnels do not wait for it. Until it answers, or if it fails,
 * these two offer only what the list is already narrowed by: a selected value always has a funnel to clear it from,
 * and an unselected one has nothing to offer yet. A device mutation does not refresh these counts: the next narrowing
 * or the store's expiry does.
 *
 * With `scope` (`deviceFacetScopeFilter`), the values counted under it are offered too, at zero where `filters` leaves
 * them out: a pick that matches nothing keeps both funnels (CU-17tkuw6erma). Read the same way, apart.
 */
export function useDirectoryFacets(
  filters: DeviceFilterInput,
  enabled: boolean,
  scope?: DeviceFilterInput,
): Pick<DeviceFilters, 'directorySources' | 'userLinks'> {
  const filter = toRelayDeviceFilter(filters);
  const { data } = useNonSuspendingQuery<useDirectoryFacetsQuery>(
    directoryFacetsQuery,
    { filter, list: true },
    enabled,
  );
  const { data: scopeData } = useNonSuspendingQuery<useDirectoryFacetsQuery>(
    directoryFacetsQuery,
    { filter: toRelayDeviceFilter(scope), list: true },
    enabled && scope !== undefined,
  );
  const facets = enabled ? data.deviceFilters : undefined;
  const scopeFacets = enabled && scope !== undefined ? scopeData.deviceFilters : undefined;
  // The URL's values, not `filter`'s: the funnels tick those, and a value `toRelayDeviceFilter` drops must stay on offer
  // to untick. A string, not arrays: compared by value, so a rebuilt array does not defeat the memo below.
  const selectedKey = enabled ? JSON.stringify([filters.directorySources ?? [], filters.userLinks ?? []]) : '[[],[]]';

  // Memoized because a fresh copy per render rebuilds the table's column defs, as in `useDeviceFilters`.
  return useMemo(() => {
    const [selectedSources, selectedLinks]: string[][] = JSON.parse(selectedKey);
    const atZero = (value: string) => ({ value, count: 0 });
    return {
      directorySources: withSelected(
        withScope(
          (facets?.directorySources ?? []).map(({ value, count }) => ({ value, count })),
          scopeFacets?.directorySources,
        ),
        selectedSources,
        atZero,
      ),
      userLinks: withSelected(
        withScope(
          (facets?.userLinks ?? []).map(({ value, count }) => ({ value, count })),
          scopeFacets?.userLinks,
        ),
        selectedLinks,
        atZero,
      ),
    };
  }, [facets, scopeFacets, selectedKey]);
}
