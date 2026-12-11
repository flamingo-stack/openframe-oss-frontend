import { DEVICE_STATUS, type DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';

/**
 * What an empty, pristine Devices list draws in place of its toolbar and rows:
 * - `list`: nothing in place of them (rows, a search or filter that matched nothing, a later page)
 * - `empty`: the host's empty state ("No devices connected")
 * - `pending`: the host's pending state, where the tenant's only devices are PENDING (CU-17tkuw6edqb)
 */
export type DevicesEmptyView = 'list' | 'empty' | 'pending';

/**
 * The tenant's PENDING devices, read from the status facet. The facet leaves its own filter out (the backend's
 * self-excluding facets), so it counts the devices the list's default, Managed, does not list. `null` when the facet
 * query failed: the count is unknown.
 */
export function pendingDeviceCount(facets: Pick<DeviceFilters, 'statuses'> | null): number | null {
  if (!facets) return null;
  return facets.statuses.find(option => option.value === DEVICE_STATUS.PENDING)?.count ?? 0;
}

/**
 * `pristineEmpty`: page 1, no search, no filter, no rows. Its PENDING devices make it the pending state where the host
 * draws one; with none, or with the count unknown, it is the host's empty state as before.
 */
export function devicesEmptyView(
  pristineEmpty: boolean,
  pendingCount: number | null,
  hasPendingState: boolean,
): DevicesEmptyView {
  if (!pristineEmpty) return 'list';
  return hasPendingState && pendingCount !== null && pendingCount > 0 ? 'pending' : 'empty';
}

/**
 * The auto-refresh tick of a list whose page came back empty: the page and the facets. The facets otherwise reload
 * only on a narrowing or a device mutation, so a Devices page left open on "No devices connected" would never see the
 * first device register as PENDING. A page with rows reads only itself, as before.
 */
export function refreshWithFacets(
  page: { rowCount: number; refetch: () => Promise<unknown> },
  refetchFacets: () => Promise<unknown>,
): () => Promise<unknown> {
  if (page.rowCount > 0) return page.refetch;
  return () => Promise.all([page.refetch(), refetchFacets()]);
}
