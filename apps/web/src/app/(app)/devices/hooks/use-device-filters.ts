'use client';

import type { DeviceFilterInput, DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useMemo } from 'react';
import { useLazyLoadQuery } from 'react-relay';
import type { deviceFiltersRelayQuery as DeviceFiltersRelayQueryType } from '@/__generated__/deviceFiltersRelayQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { deviceFiltersRelayQuery } from '@/graphql/devices/device-filters-relay';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { useDeviceEpoch } from '../utils/device-refresh';

/**
 * Filter facets (status / device type / OS / customer / tags) with counts.
 *
 * **Suspends.** Render inside the same Suspense boundary as the device list it
 * narrows: the toolbar and the table load as one unit, and showing facet counts
 * that don't match the rows below them is worse than showing neither. Failing is
 * different: give it an error boundary of its own, so a failed facet query costs
 * the filters and not the rows (see `DevicesPanel`).
 */
export function useDeviceFilters(filters?: DeviceFilterInput): DeviceFilters {
  // Refetches this query when a device mutation bumps the epoch (the only
  // way to refresh a Relay query that is already mounted), and when the error
  // boundary above it retries.
  const fetchKey = `${useDeviceEpoch()}-${useRetryKey()}`;

  const data = useLazyLoadQuery<DeviceFiltersRelayQueryType>(
    deviceFiltersRelayQuery,
    { filter: toRelayDeviceFilter(filters) },
    { fetchPolicy: 'store-and-network', fetchKey },
  );

  // Relay hands back readonly arrays; `DeviceFilters` and the table/filter-modal
  // helpers that consume it are mutable, so copy rather than cast.
  //
  // Memoized because `data.deviceFilters` is store-stable but a fresh copy is
  // not: without this every render hands the table a new object and rebuilds its
  // column defs and filter groups — on every keystroke in the search box.
  return useMemo(
    () => ({
      statuses: [...data.deviceFilters.statuses],
      connectivity: [...data.deviceFilters.connectivity],
      deviceTypes: [...data.deviceFilters.deviceTypes],
      osTypes: [...data.deviceFilters.osTypes],
      organizationIds: [...data.deviceFilters.organizationIds],
      tagKeys: [...data.deviceFilters.tagKeys],
      filteredCount: data.deviceFilters.filteredCount,
    }),
    [data.deviceFilters],
  );
}

/**
 * Reads the facets of `useDeviceFilters` for the same filter again from the network, silently: the mounted query
 * draws the answer from the store. The auto-refresh tick of an empty list (`refreshWithFacets`).
 */
export function useRefetchDeviceFilters(filters?: DeviceFilterInput): () => Promise<void> {
  return useRefetchPage<DeviceFiltersRelayQueryType>(deviceFiltersRelayQuery, { filter: toRelayDeviceFilter(filters) });
}
