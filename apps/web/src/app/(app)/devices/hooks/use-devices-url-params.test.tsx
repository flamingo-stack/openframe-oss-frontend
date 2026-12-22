/**
 * `userLinks` and `directorySources` can sit in a shared or old link. Where the list draws no USER or SOURCES column
 * there is no funnel to show or clear them, so they must narrow nothing rather than hide rows with no explanation.
 */

import { TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({
  params: {
    search: '',
    statuses: [] as string[],
    connectivity: [] as string[],
    agentVersion: [] as string[],
    mdmStatuses: [] as string[],
    osTypes: [] as string[],
    organizationIds: [] as string[],
    userLinks: ['SHARED'],
    directorySources: ['MICROSOFT_365'],
    tags: [] as string[],
    viewMode: 'table',
    sort: '',
  },
  statusDisplay: 'lifecycle' as 'lifecycle' | 'legacy',
  windowsMdm: 'off',
  setParams: (() => undefined) as (next: Record<string, string[]>) => void,
}));

// The lib's own status helpers, with the display the host would set.
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  useDeviceStatusDisplay: () => url.statusDisplay,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  CURSOR_PAGER_KEYS: ['cursor', 'page', 'dir'],
  useApiParams: () => ({
    params: url.params,
    setParam: vi.fn(),
    setParams: (next: Record<string, string[]>) => url.setParams(next),
  }),
}));
vi.mock('../mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => url.windowsMdm }));
vi.mock('@/app/hooks/use-search-param', () => ({
  useSearchParam: () => ({ search: '', setSearch: vi.fn(), debouncedSearch: '' }),
}));

import { translateLegacyDeviceStatuses } from '../utils/device-status-picks';
import { useDevicesUrlParams } from './use-devices-url-params';
import { useDevicesUrlParamsV1 } from './v1/use-devices-url-params-v1';

let container: HTMLDivElement;
let root: Root;
let latest: ReturnType<typeof useDevicesUrlParams> | null;

function Probe({ directoryColumns, statusOptions }: { directoryColumns?: boolean; statusOptions?: readonly string[] }) {
  const result = useDevicesUrlParams({ directoryColumns, statusOptions });
  // Recorded after the commit, never during render (react-hooks/globals).
  useEffect(() => {
    latest = result;
  });
  return null;
}

function render(directoryColumns?: boolean, statusOptions?: readonly string[]) {
  act(() => {
    root.render(<Probe directoryColumns={directoryColumns} statusOptions={statusOptions} />);
  });
  return latest as ReturnType<typeof useDevicesUrlParams>;
}

describe('useDevicesUrlParams, directory filters in the address', () => {
  beforeEach(() => {
    latest = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('narrows by them where the list draws the columns', () => {
    const { filters, params, tableFilters } = render(true);
    expect(filters).toMatchObject({ userLinks: ['SHARED'], directorySources: ['MICROSOFT_365'] });
    expect(params).toMatchObject({ userLinks: ['SHARED'], directorySources: ['MICROSOFT_365'] });
    expect(tableFilters).toMatchObject({ user: ['SHARED'], sources: ['MICROSOFT_365'] });
  });

  it.each([false, undefined])('ignores them everywhere with directoryColumns %s', directoryColumns => {
    const { filters, params, tableFilters } = render(directoryColumns);
    expect(filters).not.toHaveProperty('userLinks');
    expect(filters).not.toHaveProperty('directorySources');
    // The panel reads these for "is a filter active" and for its checked funnels.
    expect(params).toMatchObject({ userLinks: [], directorySources: [] });
    expect(tableFilters).toMatchObject({ user: [], sources: [] });
  });
});

describe('useDevicesUrlParams, lifecycle and connectivity', () => {
  beforeEach(() => {
    latest = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    url.params.statuses = [];
    url.params.connectivity = [];
    url.params.agentVersion = [];
    url.statusDisplay = 'lifecycle';
  });

  it('queries the default lifecycle and narrows by connectivity from the address', () => {
    url.params.connectivity = ['ONLINE'];
    const { filters, tableFilters } = render();
    expect(filters).toMatchObject({ statuses: ['MANAGED'], connectivity: ['ONLINE'] });
    // The default statuses are a query-side fallback: nothing reads as checked.
    expect(tableFilters).toMatchObject({ status: [], connectivity: ['ONLINE'] });
  });

  it('reads an old ?statuses=ONLINE link as Managed and online: Managed is the default, so nothing reads as checked', () => {
    url.params.statuses = ['ONLINE'];
    const { filters, tableFilters } = render();
    expect(filters).toMatchObject({ statuses: ['MANAGED'], connectivity: ['ONLINE'] });
    expect(tableFilters).toMatchObject({ status: [], connectivity: ['ONLINE'] });
  });

  // The filter offered Pending deletion until those devices moved to the Trash (CU-17tkuw6957e): an old link still
  // asks for it, and no funnel could show the pick or clear it.
  it('ignores an old ?statuses=PENDING_DELETION or DELETED pick on the Devices list', () => {
    url.params.statuses = ['PENDING_DELETION'];
    const only = render();
    expect(only.filters).toMatchObject({ statuses: ['MANAGED'] });
    expect(only.tableFilters).toMatchObject({ status: [] });
    url.params.statuses = ['PENDING', 'PENDING_DELETION', 'DELETED'];
    const mixed = render();
    expect(mixed.filters).toMatchObject({ statuses: ['PENDING'] });
    expect(mixed.tableFilters).toMatchObject({ status: ['PENDING'] });
  });

  // `device-managed-status` off: Online / Offline are STATUS options again, so their picks ride in STATUS.
  it('hands the filters Online / Offline inside STATUS in the legacy display, and queries the same', () => {
    url.statusDisplay = 'legacy';
    url.params.connectivity = ['ONLINE'];
    const { filters, tableFilters } = render();
    expect(filters).toMatchObject({ statuses: ['MANAGED'], connectivity: ['ONLINE'] });
    expect(tableFilters).toMatchObject({ status: ['connectivity:ONLINE'] });
    expect(tableFilters).not.toHaveProperty('connectivity');
  });

  // The Trash offers no Managed, so it draws no Connectivity or Agent version group: an address that still carries
  // them (a link from the Devices list, a hand-written one) must not narrow it, as nothing could show or clear them.
  it('ignores connectivity and agent version in the address of a list without Managed (the Trash)', () => {
    url.params.connectivity = ['ONLINE'];
    url.params.agentVersion = ['OUTDATED'];
    const { filters, params } = render(undefined, TRASH_STATUSES);
    expect(filters).toMatchObject({ statuses: ['PENDING_DELETION', 'DELETED'] });
    expect(filters).not.toHaveProperty('connectivity');
    expect(filters).not.toHaveProperty('clientOutdated');
    expect(params).toMatchObject({ connectivity: [], agentVersion: [] });
  });
});

describe('translateLegacyDeviceStatuses', () => {
  it.each([
    [['OFFLINE'], [], ['MANAGED'], ['OFFLINE']],
    [['ONLINE', 'OFFLINE'], [], ['MANAGED'], []],
    [['ONLINE', 'PENDING'], [], ['PENDING', 'MANAGED'], ['ONLINE']],
    [['ONLINE'], ['OFFLINE'], ['MANAGED'], ['OFFLINE']],
    [['MANAGED'], ['ONLINE'], ['MANAGED'], ['ONLINE']],
  ])('%j + connectivity %j → %j / %j', (statuses, connectivity, expectedStatuses, expectedConnectivity) => {
    expect(translateLegacyDeviceStatuses(statuses, connectivity)).toEqual({
      statuses: expectedStatuses,
      connectivity: expectedConnectivity,
    });
  });
});

describe('useDevicesUrlParams, the Agent version group and the sort', () => {
  beforeEach(() => {
    latest = null;
    url.params.userLinks = [];
    url.params.directorySources = [];
    url.params.sort = '';
    url.params.statuses = [];
    url.params.connectivity = [];
    url.params.agentVersion = [];
    url.statusDisplay = 'lifecycle';
    url.setParams = () => undefined;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('lists Outdated over the managed devices of the default view, never pending-deletion ones (CU-17tkuw6ax0v)', () => {
    url.params.agentVersion = ['OUTDATED'];
    const { filters, tableFilters, params } = render();
    expect(filters).toMatchObject({ statuses: ['MANAGED'], clientOutdated: true });
    expect(tableFilters).toMatchObject({ status: [], agentVersion: ['OUTDATED'] });
    expect(params.agentVersion).toEqual(['OUTDATED']);
  });

  it('sends Up to date as clientOutdated false, ANDed with the statuses ticked beside it', () => {
    url.params.statuses = ['PENDING', 'PENDING_DELETION'];
    url.params.agentVersion = ['UP_TO_DATE'];
    expect(render().filters).toMatchObject({ statuses: ['PENDING'], clientOutdated: false });
  });

  it('sends no clientOutdated with both sides or none picked', () => {
    url.params.agentVersion = ['OUTDATED', 'UP_TO_DATE'];
    const both = render().filters;
    expect(both).toMatchObject({ statuses: ['MANAGED'] });
    expect(both).not.toHaveProperty('clientOutdated');
    url.params.agentVersion = [];
    const none = render().filters;
    expect(none).toMatchObject({ statuses: ['MANAGED'] });
    expect(none).not.toHaveProperty('clientOutdated');
  });

  it("counts both sides under the statuses either would list, without the list's own pick", () => {
    url.params.agentVersion = ['OUTDATED'];
    url.params.connectivity = ['OFFLINE'];
    const { outdatedFacetFilters } = render();
    expect(outdatedFacetFilters).toMatchObject({ statuses: ['MANAGED'], connectivity: ['OFFLINE'] });
    expect(outdatedFacetFilters).not.toHaveProperty('clientOutdated');
  });

  // Pending-deletion devices, whose outdated clients the legacy display tags OUTDATED, are in the Trash now.
  it('lists Outdated over the managed devices in the legacy display too', () => {
    url.statusDisplay = 'legacy';
    url.params.agentVersion = ['OUTDATED'];
    expect(render().filters).toMatchObject({ statuses: ['MANAGED'], clientOutdated: true });
  });

  it('reads an old ?statuses=OUTDATED link as the Outdated pick, out of the statuses', () => {
    url.params.statuses = ['PENDING', 'OUTDATED'];
    const { filters, tableFilters, params } = render();
    expect(filters).toMatchObject({ statuses: ['PENDING'], clientOutdated: true });
    expect(tableFilters).toMatchObject({ status: ['PENDING'], agentVersion: ['OUTDATED'] });
    expect(params).toMatchObject({ statuses: ['PENDING'], agentVersion: ['OUTDATED'] });
  });

  it("writes the funnel's Agent version picks to agentVersion, and the statuses without them", () => {
    const setParams = vi.fn();
    url.setParams = setParams;
    render().handleFilterChange({ status: ['PENDING', 'agentVersion:OUTDATED', 'connectivity:ONLINE'] });
    render().handleFilterChange({ status: [], agentVersion: ['UP_TO_DATE'] });
    expect(setParams).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ statuses: ['PENDING'], connectivity: ['ONLINE'], agentVersion: ['OUTDATED'] }),
    );
    expect(setParams).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ statuses: [], agentVersion: ['UP_TO_DATE'] }),
    );
  });

  it('orders online first by connectivity, and outdated first only for ?sort=clientOutdated', () => {
    expect(render().sort).toEqual({ field: 'connectivity', direction: 'DESC' });
    url.params.sort = 'clientOutdated';
    expect(render().sort).toEqual({ field: 'clientOutdated', direction: 'DESC' });
    url.params.sort = 'hostname';
    expect(render().sort).toEqual({ field: 'connectivity', direction: 'DESC' });
  });
});

describe.each([
  ["Tenant Management Phase 2's", useDevicesUrlParams],
  ["main's", useDevicesUrlParamsV1],
])('the MDM picks in the address, %s list', (_list, useUrlParams) => {
  function MdmProbe({ statusOptions }: { statusOptions?: readonly string[] }) {
    const result = useUrlParams({ statusOptions });
    useEffect(() => {
      latest = result as ReturnType<typeof useDevicesUrlParams>;
    });
    return null;
  }
  const read = (statusOptions?: readonly string[]) => {
    act(() => root.render(<MdmProbe statusOptions={statusOptions} />));
    return latest as ReturnType<typeof useDevicesUrlParams>;
  };

  beforeEach(() => {
    latest = null;
    url.windowsMdm = 'on';
    url.params.mdmStatuses = ['LOCKED'];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    url.windowsMdm = 'off';
    url.params.mdmStatuses = [];
    url.setParams = () => undefined;
  });

  it('narrow the list and its Outdated counts, and read as ticked', () => {
    const { filters, outdatedFacetFilters, params, tableFilters } = read();
    expect(filters).toMatchObject({ statuses: ['MANAGED'], mdmStatuses: ['LOCKED'] });
    expect(outdatedFacetFilters).toMatchObject({ mdmStatuses: ['LOCKED'] });
    expect(params.mdmStatuses).toEqual(['LOCKED']);
    expect(tableFilters.mdmStatuses).toEqual(['LOCKED']);
  });

  it.each(['off', 'loading'] as const)('narrow nothing with windows-mdm %s', gate => {
    url.windowsMdm = gate;
    const { filters, outdatedFacetFilters, params, tableFilters } = read();
    expect(filters).not.toHaveProperty('mdmStatuses');
    expect(outdatedFacetFilters).not.toHaveProperty('mdmStatuses');
    expect(params.mdmStatuses).toEqual([]);
    expect(tableFilters.mdmStatuses).toEqual([]);
  });

  it('narrow nothing on the Trash, whose funnel has no MDM group', () => {
    const { filters, params } = read(TRASH_STATUSES);
    expect(filters).not.toHaveProperty('mdmStatuses');
    expect(params.mdmStatuses).toEqual([]);
  });

  it('are dropped when the group does not offer them: nothing could untick a sent lock', () => {
    url.params.mdmStatuses = ['LOCK_PENDING', 'nope'];
    const { filters, params } = read();
    expect(filters).not.toHaveProperty('mdmStatuses');
    expect(params.mdmStatuses).toEqual([]);
  });

  it('are written from the table funnel, the tiles and the filter window alike, and cleared by Reset', () => {
    const setParams = vi.fn<typeof url.setParams>();
    url.setParams = setParams;
    read().handleFilterChange({ status: ['MANAGED', 'mdmStatuses:LOCKED', 'mdmStatuses:WIPED'] });
    read().handleFilterChange({ status: [], mdmStatuses: ['WIPED'] });
    read().handleFilterChange({});
    expect(setParams.mock.calls.map(([next]) => next.mdmStatuses)).toEqual([['LOCKED', 'WIPED'], ['WIPED'], []]);
  });
});
