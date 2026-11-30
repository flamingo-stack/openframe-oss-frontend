'use client';

import {
  DEFAULT_DEVICES_LIST_STATUSES,
  DEVICE_CONNECTIVITY_FILTER_SECTION,
  deviceStatusFilterGroups,
  type DeviceFilterInput,
  splitStatusFilterValue,
  useDeviceStatusDisplay,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import type { TagSearchOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { useCallback, useMemo } from 'react';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { type DeviceListSort, parseDeviceListSort, splitOutdatedStatus } from '../utils/outdated-client-list';

interface UseDevicesUrlParamsOptions {
  /**
   * Default statuses applied when the user hasn't picked any.
   * - omitted → `DEFAULT_DEVICES_LIST_STATUSES` (MANAGED + PENDING_DELETION; PENDING is
   *   opt-in via the filter, DELETED and legacy ARCHIVED live on
   *   /devices/archive). Used on the main Devices page and the Customer devices tab.
   * - `[]` → no default, every status (including ARCHIVED / DELETED) returned;
   *   pair with `lockedFilters` to scope the query (e.g. the archive page).
   */
  defaultStatuses?: string[];
  /**
   * The list draws the USER and SOURCES columns. Without them `userLinks` and `directorySources` in the address narrow
   * nothing: no funnel could show them or clear them, so the rows would just go missing.
   */
  directoryColumns?: boolean;
  /**
   * The URL prefix of a list inside another page's tab (the customer's Devices tab: `devices` → `devicesSearch`,
   * `devicesCursor`, ...). The Devices page and the archive have none, so the links into them keep working.
   */
  prefix?: string;
}

const NOT_APPLIED: string[] = [];

/**
 * The list's narrowing in the URL: everything the page's cursor depends on. A change to any of them drops the pager's
 * cursor in the SAME URL write (`resetKeys`; one history entry on page 2+, so Back returns to the old view).
 */
const DEVICES_LIST_SCHEMA = defineParamSchema({
  search: { type: 'string', default: '' },
  statuses: { type: 'array', default: [] },
  connectivity: { type: 'array', default: [] },
  osTypes: { type: 'array', default: [] },
  organizationIds: { type: 'array', default: [] },
  userLinks: { type: 'array', default: [] },
  directorySources: { type: 'array', default: [] },
  tags: { type: 'array', default: [] },
  sort: { type: 'string', default: '' },
});

const DEVICES_VIEW_SCHEMA = defineParamSchema({ viewMode: { type: 'string', default: 'table' } });

/**
 * The list's view, table or tiles (`?viewMode`, prefixed like the rest). Both show the same page, so it is written
 * apart from the narrowing and a switch keeps the cursor. Shared by both panels' URL hooks.
 */
export function useDevicesViewParam(prefix: string | undefined) {
  const { params, setParam } = useApiParams(DEVICES_VIEW_SCHEMA, { prefix });
  return { viewMode: params.viewMode, setViewMode: (mode: string) => setParam('viewMode', mode) };
}

/**
 * A link from before the lifecycle / connectivity split (`?statuses=ONLINE`, from a bookmark, a dashboard card or a
 * notification) read in today's terms: ONLINE / OFFLINE are the status MANAGED plus that connectivity. Both of them
 * name every managed device, so connectivity stays open then. An explicit `connectivity` wins.
 */
export function translateLegacyDeviceStatuses(
  statuses: readonly string[],
  connectivity: readonly string[],
): { statuses: string[]; connectivity: string[] } {
  const legacy = statuses.filter(s => s === 'ONLINE' || s === 'OFFLINE');
  if (legacy.length === 0) return { statuses: [...statuses], connectivity: [...connectivity] };
  const rest = statuses.filter(s => s !== 'ONLINE' && s !== 'OFFLINE');
  return {
    statuses: rest.includes('MANAGED') ? rest : [...rest, 'MANAGED'],
    connectivity: connectivity.length > 0 || legacy.length === 2 ? [...connectivity] : legacy,
  };
}

export function useDevicesUrlParams(options: UseDevicesUrlParamsOptions = {}) {
  const defaultStatuses = options.defaultStatuses ?? DEFAULT_DEVICES_LIST_STATUSES;
  const statusDisplay = useDeviceStatusDisplay();

  const { params, setParam, setParams } = useApiParams(DEVICES_LIST_SCHEMA, {
    prefix: options.prefix,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const { viewMode, setViewMode } = useDevicesViewParam(options.prefix);

  // Local search keeps typing responsive; the shared hook debounces it to the
  // URL param and guards the back/forward sync-down against clobbering typing.
  const {
    search: localSearch,
    setSearch: setLocalSearch,
    debouncedSearch,
  } = useSearchParam(params.search, value => setParam('search', value), 500);

  // Only "key:value" pairs go to the API
  const tagValues = useMemo(
    () =>
      params.tags.flatMap(tag => {
        const i = tag.indexOf(':');
        return i > 0 ? [tag.substring(i + 1)] : [];
      }),
    [params.tags],
  );

  // Selecting exactly the default status set is the same as no selection —
  // collapse it to [] so the URL stays clean (`?statuses=` is dropped) and it
  // never reads as an active filter. Applied on both read (a URL that spells
  // out the defaults) and write (Apply with all defaults checked).
  const normalizeStatuses = useCallback(
    (statuses: string[]) =>
      statuses.length === defaultStatuses.length && defaultStatuses.every(s => statuses.includes(s)) ? [] : statuses,
    [defaultStatuses],
  );

  const legacy = useMemo(
    () => translateLegacyDeviceStatuses(params.statuses, params.connectivity ?? []),
    [params.statuses, params.connectivity],
  );
  const selectedStatuses = useMemo(() => normalizeStatuses(legacy.statuses), [legacy.statuses, normalizeStatuses]);
  const selectedConnectivity = legacy.connectivity;

  const userLinks = options.directoryColumns ? params.userLinks : NOT_APPLIED;
  const directorySources = options.directoryColumns ? params.directorySources : NOT_APPLIED;

  const normalizedParams = useMemo(
    () => ({
      ...params,
      viewMode,
      statuses: selectedStatuses,
      connectivity: selectedConnectivity,
      userLinks,
      directorySources,
    }),
    [params, viewMode, selectedStatuses, selectedConnectivity, userLinks, directorySources],
  );

  const setParamsNormalized = useCallback(
    (next: Record<string, string[]>) =>
      setParams('statuses' in next ? { ...next, statuses: normalizeStatuses(next.statuses || []) } : next),
    [setParams, normalizeStatuses],
  );

  // When the user hasn't explicitly picked statuses, the QUERY falls back to the
  // defaults (online/offline). This is query-only: the filter UI shows just the
  // explicit selection (`selectedStatuses`), so nothing looks checked in the
  // default state.
  //
  // OUTDATED is the outdated-client flag, not a status: it leaves `statuses` and goes out as
  // `clientOutdated: true`. With nothing else ticked the defaults still apply, so OUTDATED alone
  // lists the outdated devices of the default view, never archived or deleted ones.
  const { statuses: selectedDeviceStatuses, clientOutdated } = useMemo(
    () => splitOutdatedStatus(selectedStatuses),
    [selectedStatuses],
  );
  const effectiveStatuses = useMemo(
    () => (selectedDeviceStatuses.length > 0 ? selectedDeviceStatuses : defaultStatuses),
    [selectedDeviceStatuses, defaultStatuses],
  );

  // Outdated first only when the address asks for it (the outdated-client bar's Manage Devices).
  const sort: DeviceListSort = useMemo(() => parseDeviceListSort(params.sort), [params.sort]);

  const filters: DeviceFilterInput = useMemo(
    () => ({
      ...(effectiveStatuses.length > 0 && { statuses: effectiveStatuses }),
      ...(selectedConnectivity.length > 0 && { connectivity: selectedConnectivity }),
      ...(clientOutdated && { clientOutdated: true }),
      osTypes: params.osTypes,
      organizationIds: params.organizationIds,
      ...(userLinks.length > 0 && { userLinks }),
      ...(directorySources.length > 0 && { directorySources }),
      ...(tagValues.length > 0 && { tagValues }),
    }),
    [
      effectiveStatuses,
      selectedConnectivity,
      clientOutdated,
      params.osTypes,
      params.organizationIds,
      userLinks,
      directorySources,
      tagValues,
    ],
  );

  // Keyed by filter: the grid's dropdowns and the filter window have a CONNECTIVITY group of their own; the table
  // header carries it inside the STATUS funnel (the panel joins the two for the table).
  const tableFilters = useMemo(
    () => ({
      ...deviceStatusFilterGroups(selectedStatuses, selectedConnectivity, statusDisplay),
      os: params.osTypes,
      organization: params.organizationIds,
      user: userLinks,
      sources: directorySources,
    }),
    [
      selectedStatuses,
      selectedConnectivity,
      params.osTypes,
      params.organizationIds,
      userLinks,
      directorySources,
      statusDisplay,
    ],
  );

  const tagOptions: TagSearchOption<string>[] = useMemo(
    () => params.tags.map(tag => ({ label: tag, value: tag })),
    [params.tags],
  );

  const handleFilterChange = useCallback(
    (columnFilters: Record<string, string[]>) => {
      // The table's STATUS funnel holds its Connectivity picks as `connectivity:ONLINE`; the grid and the filter
      // window hand them over under their own key.
      const status = splitStatusFilterValue(columnFilters.status);
      setParamsNormalized({
        statuses: status.statuses,
        connectivity: [...status.connectivity, ...(columnFilters[DEVICE_CONNECTIVITY_FILTER_SECTION] ?? [])],
        osTypes: columnFilters.os || [],
        organizationIds: columnFilters.organization || [],
        userLinks: columnFilters.user || [],
        directorySources: columnFilters.sources || [],
      });
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    },
    [setParamsNormalized],
  );

  const handleTagRemove = useCallback(
    (value: string) => {
      setParam(
        'tags',
        params.tags.filter(t => t !== value),
      );
    },
    [params.tags, setParam],
  );

  const handleClearAll = useCallback(() => {
    setLocalSearch('');
    setParams({ tags: [], search: '' });
  }, [setParams, setLocalSearch]);

  return {
    params: normalizedParams,
    setParam,
    setParams: setParamsNormalized,
    setViewMode,
    // The pager's `resetOn`: the address's own narrowing (filters, search, sort), not what the list makes of it, so a
    // gate that answers later (the USER and SOURCES columns) never reads as a new narrowing; never the view mode.
    resetOn: JSON.stringify(params),
    localSearch,
    setLocalSearch,
    debouncedSearch,
    filters,
    sort,
    tableFilters,
    tagOptions,
    handleFilterChange,
    handleTagRemove,
    handleClearAll,
  };
}
