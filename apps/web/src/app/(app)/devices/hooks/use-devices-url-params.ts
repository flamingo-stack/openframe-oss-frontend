'use client';

import {
  DEFAULT_DEVICES_LIST_STATUSES,
  DEFAULT_VISIBLE_STATUSES,
  DEVICE_AGENT_VERSION_FILTER_SECTION,
  DEVICE_CONNECTIVITY_FILTER_SECTION,
  deviceStatusFilterGroups,
  type DeviceFilterInput,
  offersManagedStatus,
  splitStatusFilterValue,
  useDeviceStatusDisplay,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import type { TagSearchOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { useCallback, useMemo } from 'react';
import { useSearchParam } from '@/app/hooks/use-search-param';
import {
  agentVersionNarrowing,
  type AgentVersionNarrowing,
  type DeviceListSort,
  parseDeviceListSort,
  readAgentVersionParams,
} from '../utils/outdated-client-list';

interface UseDevicesUrlParamsOptions {
  /**
   * The statuses the list may show and its filter offers (the Trash's `TRASH_STATUSES`): with none picked it lists them
   * all. Omitted: the Devices list's, `DEFAULT_VISIBLE_STATUSES` (Managed, Pending), listing
   * `DEFAULT_DEVICES_LIST_STATUSES` (Managed) with none picked. A pick outside them (an old or hand-written
   * `?statuses=PENDING_DELETION`) is ignored: no funnel could show it, so the rows would narrow with no explanation.
   * Without Managed among them (the Trash), `connectivity` and `agentVersion` in the address narrow nothing either.
   */
  statusOptions?: readonly string[];
  /**
   * The list draws the USER and SOURCES columns. Without them `userLinks` and `directorySources` in the address narrow
   * nothing: no funnel could show them or clear them, so the rows would just go missing.
   */
  directoryColumns?: boolean;
  /**
   * The URL prefix of a list inside another page's tab (the customer's Devices tab: `devices` → `devicesSearch`,
   * `devicesCursor`, ...). The Devices page and the Trash have none, so the links into them keep working.
   */
  prefix?: string;
}

/** A filter in the address the list does not apply: one stable empty value, so the memos over it hold. */
const NOT_APPLIED: string[] = [];

/**
 * The list's narrowing in the URL: everything the page's cursor depends on. A change to any of them drops the pager's
 * cursor in the SAME URL write (`resetKeys`; one history entry on page 2+, so Back returns to the old view).
 */
const DEVICES_LIST_SCHEMA = defineParamSchema({
  search: { type: 'string', default: '' },
  statuses: { type: 'array', default: [] },
  connectivity: { type: 'array', default: [] },
  agentVersion: { type: 'array', default: [] },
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

/**
 * The list's query filters, and what its Outdated / Up to date counts are taken under: the same narrowing without the
 * list's own agent version pick, over the statuses either pick would list, so a count says what ticking that side
 * lists. Shared by both panels' URL hooks.
 */
export function useNarrowedDeviceFilters(narrowing: AgentVersionNarrowing, otherFilters: DeviceFilterInput) {
  const filters: DeviceFilterInput = useMemo(
    () => ({
      ...(narrowing.statuses.length > 0 && { statuses: narrowing.statuses }),
      ...(narrowing.clientOutdated !== undefined && { clientOutdated: narrowing.clientOutdated }),
      ...otherFilters,
    }),
    [narrowing, otherFilters],
  );
  const outdatedFacetFilters: DeviceFilterInput = useMemo(
    () => ({
      ...(narrowing.facetStatuses.length > 0 && { statuses: narrowing.facetStatuses }),
      ...otherFilters,
    }),
    [narrowing, otherFilters],
  );
  return { filters, outdatedFacetFilters };
}

/**
 * The list's status, connectivity and agent version picks as the address holds them, within its status scope
 * (`UseDevicesUrlParamsOptions.statusOptions`), and the statuses it lists with none picked. Old links are read in
 * today's terms. `normalizeStatuses` (on read and on Apply) drops a status the list does not offer, and reads exactly
 * the defaults as no pick, so `?statuses=` stays out of the URL and nothing looks checked. Shared by both panels' URL
 * hooks.
 */
export function useDeviceStatusPicks(
  statusOptions: readonly string[] | undefined,
  address: { statuses: string[]; connectivity: string[]; agentVersion: string[] },
) {
  const offeredStatuses: readonly string[] = statusOptions ?? DEFAULT_VISIBLE_STATUSES;
  const defaultStatuses: readonly string[] = statusOptions ?? DEFAULT_DEVICES_LIST_STATUSES;
  const normalizeStatuses = useCallback(
    (picked: string[]) => {
      const statuses = picked.filter(s => offeredStatuses.includes(s));
      const isDefault = statuses.length === defaultStatuses.length && defaultStatuses.every(s => statuses.includes(s));
      return isDefault ? [] : statuses;
    },
    [defaultStatuses, offeredStatuses],
  );

  const legacy = useMemo(
    () => translateLegacyDeviceStatuses(address.statuses, address.connectivity),
    [address.statuses, address.connectivity],
  );
  const linked = useMemo(
    () => readAgentVersionParams(legacy.statuses, address.agentVersion),
    [legacy.statuses, address.agentVersion],
  );
  const selectedStatuses = useMemo(() => normalizeStatuses(linked.statuses), [linked.statuses, normalizeStatuses]);
  // A list without Managed (the Trash) draws no Connectivity or Agent version group: nothing could show or clear them.
  const offersManaged = offersManagedStatus(offeredStatuses);

  return {
    defaultStatuses,
    normalizeStatuses,
    selectedStatuses,
    selectedConnectivity: offersManaged ? legacy.connectivity : NOT_APPLIED,
    selectedAgentVersion: offersManaged ? linked.agentVersion : NOT_APPLIED,
  };
}

export function useDevicesUrlParams(options: UseDevicesUrlParamsOptions = {}) {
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

  const { defaultStatuses, normalizeStatuses, selectedStatuses, selectedConnectivity, selectedAgentVersion } =
    useDeviceStatusPicks(options.statusOptions, params);

  const userLinks = options.directoryColumns ? params.userLinks : NOT_APPLIED;
  const directorySources = options.directoryColumns ? params.directorySources : NOT_APPLIED;

  const normalizedParams = useMemo(
    () => ({
      ...params,
      viewMode,
      statuses: selectedStatuses,
      connectivity: selectedConnectivity,
      agentVersion: selectedAgentVersion,
      userLinks,
      directorySources,
    }),
    [params, viewMode, selectedStatuses, selectedConnectivity, selectedAgentVersion, userLinks, directorySources],
  );

  const setParamsNormalized = useCallback(
    (next: Record<string, string[]>) =>
      setParams('statuses' in next ? { ...next, statuses: normalizeStatuses(next.statuses || []) } : next),
    [setParams, normalizeStatuses],
  );

  // When the user hasn't explicitly picked statuses, the QUERY falls back to the
  // defaults (`defaultStatuses`). This is query-only: the filter UI shows just the
  // explicit selection (`selectedStatuses`), so nothing looks checked in the
  // default state. An agent version pick goes out as `clientOutdated` and leaves out the statuses whose devices never
  // show the outdated mark (`agentVersionNarrowing`).
  const narrowing = useMemo(
    () => agentVersionNarrowing(selectedStatuses, selectedAgentVersion, defaultStatuses, statusDisplay),
    [selectedStatuses, selectedAgentVersion, defaultStatuses, statusDisplay],
  );

  // Outdated first only when the address asks for it (the outdated-client bar's Manage Devices).
  const sort: DeviceListSort = useMemo(() => parseDeviceListSort(params.sort), [params.sort]);

  // Everything but the statuses and the agent version: the list and its outdated-client counts share it.
  const otherFilters: DeviceFilterInput = useMemo(
    () => ({
      ...(selectedConnectivity.length > 0 && { connectivity: selectedConnectivity }),
      osTypes: params.osTypes,
      organizationIds: params.organizationIds,
      ...(userLinks.length > 0 && { userLinks }),
      ...(directorySources.length > 0 && { directorySources }),
      ...(tagValues.length > 0 && { tagValues }),
    }),
    [selectedConnectivity, params.osTypes, params.organizationIds, userLinks, directorySources, tagValues],
  );

  const { filters, outdatedFacetFilters } = useNarrowedDeviceFilters(narrowing, otherFilters);

  // Keyed by filter: the grid's dropdowns and the filter window have CONNECTIVITY and AGENT VERSION groups of their
  // own; the table header carries them inside the status funnel (the panel joins them for the table).
  const tableFilters = useMemo(
    () => ({
      ...deviceStatusFilterGroups(selectedStatuses, selectedConnectivity, statusDisplay, selectedAgentVersion),
      os: params.osTypes,
      organization: params.organizationIds,
      user: userLinks,
      sources: directorySources,
    }),
    [
      selectedStatuses,
      selectedConnectivity,
      selectedAgentVersion,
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
      // The table's status funnel holds its Connectivity and Agent version picks as `connectivity:ONLINE` and
      // `agentVersion:OUTDATED`; the grid and the filter window hand them over under their own keys.
      const status = splitStatusFilterValue(columnFilters.status);
      setParamsNormalized({
        statuses: status.statuses,
        connectivity: [...status.connectivity, ...(columnFilters[DEVICE_CONNECTIVITY_FILTER_SECTION] ?? [])],
        agentVersion: [...status.agentVersion, ...(columnFilters[DEVICE_AGENT_VERSION_FILTER_SECTION] ?? [])],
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
    outdatedFacetFilters,
    sort,
    tableFilters,
    tagOptions,
    handleFilterChange,
    handleTagRemove,
    handleClearAll,
  };
}
