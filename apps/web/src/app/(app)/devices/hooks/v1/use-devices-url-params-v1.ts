'use client';
// Main's apps/web/src/app/(app)/devices/hooks/use-devices-url-params.ts, rendered while tenant-management-v2 is off. Deleted with the flag.

import {
  DEFAULT_DEVICES_LIST_STATUSES,
  DEFAULT_VISIBLE_STATUSES,
  DEVICE_AGENT_VERSION_FILTER_SECTION,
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
import {
  agentVersionNarrowing,
  type DeviceListSort,
  parseDeviceListSort,
  readAgentVersionParams,
} from '../../utils/outdated-client-list';
import {
  translateLegacyDeviceStatuses,
  useDevicesViewParam,
  useNarrowedDeviceFilters,
} from '../use-devices-url-params';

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
  tags: { type: 'array', default: [] },
  sort: { type: 'string', default: '' },
});

interface UseDevicesUrlParamsOptions {
  /**
   * The statuses the list may show and its filter offers (the Trash's `TRASH_STATUSES`): with none picked it lists them
   * all. Omitted: the Devices list's, `DEFAULT_VISIBLE_STATUSES` (Managed, Pending), listing
   * `DEFAULT_DEVICES_LIST_STATUSES` (Managed) with none picked. A pick outside them (an old or hand-written
   * `?statuses=PENDING_DELETION`) is ignored: no funnel could show it, so the rows would narrow with no explanation.
   */
  statusOptions?: readonly string[];
  /**
   * The URL prefix of a list inside another page's tab (the customer's Devices tab: `devices` → `devicesSearch`,
   * `devicesCursor`, ...). The Devices page and the Trash have none, so the links into them keep working.
   */
  prefix?: string;
}

export function useDevicesUrlParamsV1(options: UseDevicesUrlParamsOptions = {}) {
  const offeredStatuses: readonly string[] = options.statusOptions ?? DEFAULT_VISIBLE_STATUSES;
  const defaultStatuses: readonly string[] = options.statusOptions ?? DEFAULT_DEVICES_LIST_STATUSES;
  const statusDisplay = useDeviceStatusDisplay();

  const { params, setParam, setParams } = useApiParams(DEVICES_LIST_SCHEMA, {
    prefix: options.prefix,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  // Table or tiles shows the same page: a switch keeps the cursor.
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
    (picked: string[]) => {
      const statuses = picked.filter(s => offeredStatuses.includes(s));
      const isDefault = statuses.length === defaultStatuses.length && defaultStatuses.every(s => statuses.includes(s));
      return isDefault ? [] : statuses;
    },
    [defaultStatuses, offeredStatuses],
  );

  const legacy = useMemo(
    () => translateLegacyDeviceStatuses(params.statuses, params.connectivity ?? []),
    [params.statuses, params.connectivity],
  );
  const linked = useMemo(
    () => readAgentVersionParams(legacy.statuses, params.agentVersion),
    [legacy.statuses, params.agentVersion],
  );
  const selectedStatuses = useMemo(() => normalizeStatuses(linked.statuses), [linked.statuses, normalizeStatuses]);
  const selectedConnectivity = legacy.connectivity;
  const selectedAgentVersion = linked.agentVersion;

  const normalizedParams = useMemo(
    () => ({
      ...params,
      viewMode,
      statuses: selectedStatuses,
      connectivity: selectedConnectivity,
      agentVersion: selectedAgentVersion,
    }),
    [params, viewMode, selectedStatuses, selectedConnectivity, selectedAgentVersion],
  );

  const setParamsNormalized = useCallback(
    (next: Record<string, string[]>) =>
      setParams('statuses' in next ? { ...next, statuses: normalizeStatuses(next.statuses || []) } : next),
    [setParams, normalizeStatuses],
  );

  // When the user hasn't explicitly picked statuses, the QUERY falls back to the
  // defaults (online/offline). This is query-only: the filter UI shows just the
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
      ...(tagValues.length > 0 && { tagValues }),
    }),
    [selectedConnectivity, params.osTypes, params.organizationIds, tagValues],
  );

  const { filters, outdatedFacetFilters } = useNarrowedDeviceFilters(narrowing, otherFilters);

  const tableFilters = useMemo(
    () => ({
      ...deviceStatusFilterGroups(selectedStatuses, selectedConnectivity, statusDisplay, selectedAgentVersion),
      os: params.osTypes,
      organization: params.organizationIds,
    }),
    [
      selectedStatuses,
      selectedConnectivity,
      selectedAgentVersion,
      params.osTypes,
      params.organizationIds,
      statusDisplay,
    ],
  );

  const tagOptions: TagSearchOption<string>[] = useMemo(
    () => params.tags.map(tag => ({ label: tag, value: tag })),
    [params.tags],
  );

  const handleFilterChange = useCallback(
    (columnFilters: Record<string, string[]>) => {
      const status = splitStatusFilterValue(columnFilters.status);
      setParamsNormalized({
        statuses: status.statuses,
        connectivity: [...status.connectivity, ...(columnFilters[DEVICE_CONNECTIVITY_FILTER_SECTION] ?? [])],
        agentVersion: [...status.agentVersion, ...(columnFilters[DEVICE_AGENT_VERSION_FILTER_SECTION] ?? [])],
        osTypes: columnFilters.os || [],
        organizationIds: columnFilters.organization || [],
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
    // The pager's `resetOn`: the address's own narrowing (filters, search, sort), never the view mode.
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
