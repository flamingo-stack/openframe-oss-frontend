'use client';

import type { DeviceFilterInput, DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql } from 'react-relay';
import type { useDeviceFacetScopeQuery } from '@/__generated__/useDeviceFacetScopeQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { withScope } from '@/lib/facet-options';
import { offeredDeviceStatuses } from '../utils/device-status-picks';

const deviceFacetScopeQuery = graphql`
  query useDeviceFacetScopeQuery($filter: DeviceFilterInput, $list: Boolean!) {
    deviceFilters(filter: $filter) @include(if: $list) {
      statuses {
        value
        count
      }
      connectivity {
        value
        count
      }
      osTypes {
        value
        count
      }
      organizationIds {
        value
        label
        count
      }
    }
  }
`;

/** The values the Management, Connectivity, OS and Customer funnels offer over a list's whole scope. */
export type DeviceFacetScope = NonNullable<useDeviceFacetScopeQuery['response']['deviceFilters']>;

/**
 * What a list holds with nothing picked: every status it offers to pick and what the host locks it to (the customer
 * of a customer's tab). The funnels offer the values counted under it, whatever the picks leave (`useDeviceFacetScope`).
 */
export function deviceFacetScopeFilter(
  statusOptions: readonly string[] | undefined,
  lockedFilters: Partial<DeviceFilterInput> | undefined,
): DeviceFilterInput {
  return { statuses: [...offeredDeviceStatuses(statusOptions)], ...lockedFilters };
}

/**
 * The Management, Connectivity, OS and Customer values of the list's whole scope (`deviceFacetScopeFilter`), apart
 * from `useDeviceFilters`: those count under the picks, so a pick that matches nothing empties every other funnel
 * (CU-17tkuw6erma). Never suspends or throws, so the rows and the funnels do not wait for it: until it answers, or if
 * it fails, the funnels offer what `useDeviceFilters` counts, as before. Like `useDirectoryFacets`, a device mutation
 * does not refresh it: the store's expiry does.
 */
export function useDeviceFacetScope(scope: DeviceFilterInput): DeviceFacetScope | undefined {
  const { data } = useNonSuspendingQuery<useDeviceFacetScopeQuery>(deviceFacetScopeQuery, {
    filter: toRelayDeviceFilter(scope),
    list: true,
  });
  return data.deviceFilters ?? undefined;
}

/** A scope row as a funnel option reads it. */
const valueAndCount = ({ value, count }: { value: string; count: number }) => ({ value, count });

/** `facets` with every value of `scope` its funnels leave out appended at zero (`withScope`); its counts as they are. */
export function withDeviceFacetScope(facets: DeviceFilters, scope: DeviceFacetScope | undefined): DeviceFilters {
  if (!scope) return facets;
  return {
    ...facets,
    statuses: withScope(facets.statuses, scope.statuses.map(valueAndCount)),
    connectivity: facets.connectivity && withScope(facets.connectivity, scope.connectivity.map(valueAndCount)),
    osTypes: withScope(facets.osTypes, scope.osTypes.map(valueAndCount)),
    organizationIds: withScope(
      facets.organizationIds,
      scope.organizationIds.map(({ value, label, count }) => ({ value, label, count })),
    ),
  };
}
