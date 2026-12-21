'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  buildDevicePanelActions,
  DEVICE_AGENT_VERSION_FILTER_SECTION,
  DEVICE_CONNECTIVITY_FILTER_SECTION,
  type DeviceFilterInput,
  type DeviceFilters,
  DevicesPanelView,
  getDeviceActionsColumn,
  getDeviceFilterColumns,
  joinStatusFilterValue,
  offersManagedStatus,
  TRASH_STATUSES,
  useDeviceStatusDisplay,
  useTagFilterModal,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  AutoRefreshControl,
  type ColumnFiltersState,
  type DataTableSettings,
  type OnChangeFn,
  LoadingWhen,
  type PageActionButton,
  PageError,
  PageLayout,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  type CursorPagerVariables,
  useContentMdUp,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  useTenantManagementGate,
  useTenantManagementV2Gate,
} from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { DeviceActionsDropdown } from '@/app/(app)/devices/components/device-actions-dropdown';
import { DeviceFacets } from '@/app/(app)/devices/components/device-facets';
import {
  type DeviceFacetScope,
  deviceFacetScopeFilter,
  useDeviceFacetScope,
  withDeviceFacetScope,
} from '@/app/(app)/devices/hooks/use-device-facet-scope';
import { useRefetchDeviceFilters } from '@/app/(app)/devices/hooks/use-device-filters';
import { type UseDevicesResult, useDevices } from '@/app/(app)/devices/hooks/use-devices';
import { useDevicesUrlParams } from '@/app/(app)/devices/hooks/use-devices-url-params';
import { useDirectoryFacets } from '@/app/(app)/devices/hooks/use-directory-facets';
import { useDirectoryGateAnswer } from '@/app/(app)/devices/hooks/use-directory-gate';
import { useOutdatedClientFacet } from '@/app/(app)/devices/hooks/use-outdated-client-facet';
import { useRowRemoteAccessPolicies } from '@/app/(app)/devices/hooks/use-remote-access-policy';
import { RowMdmContext, useRowMdm } from '@/app/(app)/devices/mdm/hooks/use-row-mdm';
import { DEVICES_PAGE_SIZE } from '@/app/(app)/devices/queries/devices-api';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { isDeletedDevice } from '@/app/(app)/devices/utils/device-action-utils';
import { bumpDeviceEpoch, useDeviceEpoch } from '@/app/(app)/devices/utils/device-refresh';
import type { DeviceListSort } from '@/app/(app)/devices/utils/outdated-client-list';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { drawsNewForm } from '@/lib/feature-flags';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { ContentErrorBoundary } from '../content-error-boundary';
import { EMBEDDED_PAGE_OFFSET } from '../embedded-page';
import { NO_ITEMS } from '../no-next-page';
import { renderRowMenuPending } from '../row-menu-pending';
import { readCursor, StaleCursorBoundary } from '../stale-cursor-boundary';
import { rememberDirectoryColumns, useDirectoryColumnsShownLast } from './devices-directory-columns';
import { devicesEmptyView, pendingDeviceCount, refreshWithFacets } from './devices-empty-view';
import { devicesTableGridProps } from './devices-table-settings';
import { devicesViewMode } from './devices-view-mode';
import { DevicesPanelV1 } from './v1/devices-panel-v1';

/** The loaded table's actions column while the rows are read: their "…", inert. */
const PENDING_ACTIONS_COLUMN = getDeviceActionsColumn<Device>(renderRowMenuPending);
/** The same width with nothing in it, for the Trash: its rows are mostly read-only records, which have no menu. */
const PENDING_TRASH_ACTIONS_COLUMN = getDeviceActionsColumn<Device>();

interface DirectoryPanelState {
  /** USER and SOURCES are drawn (Figma 865:55733, 187:61663), and those filters in the address apply. */
  columns: boolean;
  /** The count is out: the answer that would add two columns is on its way. */
  countOut: boolean;
  /** USER and SOURCES in the loading table: the answer, or while it is out what this browser's last list had. */
  pendingColumns: boolean;
}

/**
 * The panel's one read of the directory gate. Only the drawing of the rows waits for it (`DevicesPanelContent`): the
 * list is asked for at once, so the count costs a list that fails no extra time.
 */
function useDirectoryPanelState(panel: DevicesPanelProps): DirectoryPanelState {
  const { gate, settled } = useDirectoryGateAnswer();
  const flag = useTenantManagementGate();
  const shownLast = useDirectoryColumnsShownLast();
  // A failed count reads `off` but is no answer about the tenant: what this browser remembered stays.
  const answered = !panel.withoutDirectory && settled;
  useEffect(() => {
    if (answered) rememberDirectoryColumns(gate === 'on');
  }, [answered, gate]);
  if (panel.withoutDirectory) return { columns: false, countOut: false, pendingColumns: false };
  return {
    columns: gate === 'on',
    countOut: flag === 'on' && gate === 'loading',
    pendingColumns: gate === 'loading' ? shownLast : gate === 'on',
  };
}

/**
 * The per-row overflow menu; none on a deleted device, a read-only record (the Trash's pending-deletion rows keep
 * theirs, Force Delete in it). Post-action list refresh is handled centrally, so it takes no callback.
 */
function renderDeviceRowActions(device: Device): ReactNode {
  if (isDeletedDevice(device.status)) return null;
  return <DeviceActionsDropdown device={device} context="table" />;
}

const ACTIONS_COLUMN = getDeviceActionsColumn<Device>(renderDeviceRowActions);

/** The Agent version group is offered: the status filter is shown and offers MANAGED (the Trash's does not). */
function offersAgentVersion(panel: DevicesPanelProps): boolean {
  return !panel.hideFilters?.includes('status') && offersManagedStatus(panel.statusOptions);
}

export interface DevicesPanelProps {
  /** Page title shown in the PageLayout header. */
  title?: string;
  /** The line under the title (e.g. what the Trash holds). */
  subtitle?: string;
  /** Back button rendered above the title (e.g. on the Trash page). */
  backButton?: { label?: string; onClick: () => void };
  /** Destination of the "Add Device" button. */
  addDeviceHref?: string;
  /** When false, drops the "Add Device" header button (e.g. on the Trash page). */
  showAddDevice?: boolean;
  /** When set, shows a "Trash" header button linking to the Trash. */
  trashHref?: string;
  /** Filters merged on top of URL-driven filters (e.g. lock to a single organization). */
  lockedFilters?: Partial<DeviceFilterInput>;
  /** Column ids to drop from the table (e.g. 'organization' when scoped to one org). */
  hideColumns?: string[];
  /**
   * Filter keys to drop from the filter UI — the FilterModal, the grid filter
   * row, and the table column-header filter (the column itself stays visible),
   * e.g. 'organization' when scoped to one org.
   */
  hideFilters?: string[];
  /**
   * The statuses the list shows and its status filter offers (the Trash's `TRASH_STATUSES`): none picked lists them
   * all, and a pick outside them is ignored. Default: the Devices list's, Managed and Pending, listing Managed.
   */
  statusOptions?: readonly string[];
  /** Message shown when the list is empty (with search/filters active or no `emptyState` given). */
  emptyMessage?: string;
  /**
   * Overrides the PageLayout wrapper className. Pass an empty string to disable
   * the default side/bottom padding (e.g. when embedded inside a tab whose parent
   * already provides padding).
   */
  className?: string;
  /**
   * Render inside a tab (e.g. customer details) — drops the standalone top padding
   * via `EMBEDDED_PAGE_OFFSET` so the header sits flush under the tab bar.
   */
  embedded?: boolean;
  /**
   * Empty state rendered instead of the toolbar + list when there are
   * no devices and no active search/filters. Pass from the standalone Devices
   * page; omit in embedded contexts to keep the inline "no results" message.
   */
  emptyState?: ReactNode;
  /**
   * Drawn in place of `emptyState` where the tenant's only devices are PENDING, which the list leaves out until a
   * status is picked (CU-17tkuw6edqb); gets their count. Omitted: `emptyState` whatever they are.
   */
  pendingEmptyState?: (pendingCount: number) => ReactNode;
  /**
   * When true, the tenant has no organizations (customers) to attach a device to.
   * Surfaces an "Add Customer" action and shows a banner prompting the user to add
   * a customer first. Pass from the standalone Devices page; omit in embedded
   * contexts where an organization always exists.
   */
  noOrganizations?: boolean;
  /**
   * When true, the organization check is still in flight. "Add Device" stays
   * disabled as a safety measure, but the "no customer" banner is suppressed so
   * it doesn't flash before the answer is known.
   */
  isCheckingOrganizations?: boolean;
  /** No USER or SOURCES columns, whatever the tenant has: the Trash's deleted records. */
  withoutDirectory?: boolean;
  /**
   * The table's layout. `grid` draws the lib's grid table (48px one-line rows, pinned device and action columns) at
   * every width: the page's scroll area where the panel is the page, at its natural height when `embedded`. Default:
   * card rows.
   */
  tableLayout?: TableLayout;
  /**
   * The grid table's settings (the key its column layout is kept under). Default: the Devices page's. A host whose
   * table draws other columns passes its own, so the saved layouts do not mix.
   */
  tableSettings?: DataTableSettings;
  /**
   * The URL prefix of the list's params, its pager's and auto-refresh's among them, where the panel sits in another
   * page's tab: the customer's Devices tab passes `devices` (`devicesSearch`, `devicesCursor`, `devicesViewMode`, ...).
   * None on the Devices page and the Trash, so the links into them (`routes.devices.filtered`) keep working.
   */
  paramPrefix?: string;
}

function DevicesPanelContent(body: DevicesPanelBodyProps) {
  const { panel: props, directory, urlParams, pager, query, viewMode } = body;
  const directoryColumns = directory.columns;

  // Every value the list holds with nothing picked stays on offer, at zero where the picks leave it out.
  const facetScope = deviceFacetScopeFilter(props.statusOptions, props.lockedFilters);
  const fleetScope = useDeviceFacetScope(facetScope);
  const directoryFacets = useDirectoryFacets(query.filters, directoryColumns, facetScope);
  const outdatedFacet = useOutdatedClientFacet(
    query.outdatedFacetFilters,
    urlParams.params.agentVersion,
    offersAgentVersion(props),
  );
  // The lock and wipe marks and the row menus' MDM group: the table's, where its row menus have commands to send (not
  // the Trash). Its auto-refresh reads them again with the page.
  const { page: list, sources: mdmSources } = useRowMdm(
    useDevices(query.filters, query.search, query.sort, query.page),
    viewMode === 'table' && offersManagedStatus(props.statusOptions),
  );
  const refetchFacets = useRefetchDeviceFilters(query.filters);
  const epoch = useDeviceEpoch();
  // One page per read: the pager row, the auto-refresh picker and its timer, and the drop of a cursor the server
  // ignored (an empty page 2+, e.g. after an edit emptied it). An empty page's tick reads the facets too.
  const paged = usePagedTable({
    pager,
    pageInfo: list.pageInfo,
    rowCount: list.rowCount,
    prefix: props.paramPrefix,
    refetch: refreshWithFacets(list, refetchFacets),
    isPending: query.isPending,
  });

  // Only a synced-connection count that is out when the list first answers holds the rows, so the USER and SOURCES
  // columns arrive with them. Read on the render that commits, as the ones that suspended on the list are thrown away. A
  // count that answers after the rows are drawn adds the columns under them instead of pulling the rows, a typed search
  // and an open modal away.
  const [countOutAtFirstDraw] = useState(directory.countOut);
  const holdRows = countOutAtFirstDraw && directory.countOut;

  const renderPanel = (fleetFacets: DeviceFilters | null) =>
    holdRows ? (
      <DevicesPanelPending {...body} />
    ) : (
      <DevicesPanelLoaded
        panel={props}
        urlParams={urlParams}
        list={list}
        paged={paged}
        isNarrowing={query.isPending}
        directoryColumns={directoryColumns}
        fleetFacets={fleetFacets}
        fleetScope={fleetScope}
        directoryFacets={directoryFacets}
        outdatedFacet={outdatedFacet}
      />
    );

  // The facets load with the rows (one Suspense boundary) but fail apart from them: a failed facet query used to
  // take the whole panel down while the list had answered. Now it costs only the filters, and the panel is drawn
  // without them. A different narrowing or a device mutation asks again.
  return (
    <RowMdmContext value={mdmSources}>
      <ContentErrorBoundary
        label="DeviceFilters"
        resetKey={JSON.stringify([query.filters, epoch])}
        fallback={() => renderPanel(null)}
      >
        <DeviceFacets filters={query.filters}>{renderPanel}</DeviceFacets>
      </ContentErrorBoundary>
    </RowMdmContext>
  );
}

interface DevicesPanelLoadedProps {
  panel: DevicesPanelProps;
  urlParams: ReturnType<typeof useDevicesUrlParams>;
  list: UseDevicesResult;
  /** The page's pager row and auto-refresh picker (`usePagedTable`). */
  paged: ReturnType<typeof usePagedTable>;
  /** The rows on screen are the previous variables' (a narrowing or a page move is being read): they dim. */
  isNarrowing: boolean;
  directoryColumns: boolean;
  /** `null` when the facet query failed: no options, so no funnels, no grid filter row, an empty filter modal. */
  fleetFacets: DeviceFilters | null;
  /** The fleet facets' values over the list's whole scope (`useDeviceFacetScope`); absent until it answers. */
  fleetScope: DeviceFacetScope | undefined;
  directoryFacets: Pick<DeviceFilters, 'directorySources' | 'userLinks'>;
  /** The Agent version group's counts (`useOutdatedClientFacet`); absent: no Agent version group. */
  outdatedFacet: Pick<DeviceFilters, 'clientOutdated'>;
}

function DevicesPanelLoaded({
  panel,
  urlParams,
  list,
  paged,
  isNarrowing,
  directoryColumns,
  fleetFacets,
  fleetScope,
  directoryFacets,
  outdatedFacet,
}: DevicesPanelLoadedProps) {
  const {
    title = 'Devices',
    subtitle,
    backButton,
    addDeviceHref = routes.devices.new(),
    showAddDevice = true,
    trashHref,
    hideColumns,
    hideFilters,
    statusOptions,
    emptyMessage = 'No devices found. Try adjusting your search or filters.',
    className = '',
    embedded = false,
    emptyState,
    pendingEmptyState,
    noOrganizations = false,
    isCheckingOrganizations = false,
    tableLayout,
  } = panel;
  const router = useRouter();
  const deviceFilters = useMemo(
    () => fleetFacets && { ...withDeviceFacetScope(fleetFacets, fleetScope), ...directoryFacets, ...outdatedFacet },
    [fleetFacets, fleetScope, directoryFacets, outdatedFacet],
  );

  const {
    params,
    setParams,
    setViewMode,
    localSearch,
    setLocalSearch,
    tableFilters,
    tagOptions,
    handleFilterChange,
    handleTagRemove,
    handleClearAll,
  } = urlParams;

  const { devices, filteredCount } = list;
  // The grid where its switch is drawn, the table on a narrower page (`devicesViewMode`).
  const viewMode = devicesViewMode(params.viewMode, useContentMdUp());
  const statusDisplay = useDeviceStatusDisplay();

  // The status column reflects only the user's explicit selection — the default
  // statuses are a query-side fallback and must not render as checked filters.
  // The table carries the Connectivity and Agent version picks inside the status funnel (`connectivity:ONLINE`,
  // `agentVersion:OUTDATED`): they have no column of their own.
  const columnFilters = useMemo<ColumnFiltersState>(() => {
    const {
      [DEVICE_CONNECTIVITY_FILTER_SECTION]: connectivity = [],
      [DEVICE_AGENT_VERSION_FILTER_SECTION]: agentVersion = [],
      status = [],
      ...rest
    } = tableFilters;
    const statusValue = joinStatusFilterValue(status, connectivity, agentVersion);
    return [
      ...(statusValue.length > 0 ? [{ id: 'status', value: statusValue }] : []),
      ...Object.entries(rest).flatMap(([id, value]) => (value.length > 0 ? [{ id, value }] : [])),
    ];
  }, [tableFilters]);

  const hasActiveDeviceFilters = columnFilters.length > 0 || params.tags.length > 0;

  // Pristine, genuinely-empty view (no search, no filters, no devices): show the
  // empty state instead of the toolbar + list, when one is provided.
  // `!isNarrowing` matters: the rows are DEFERRED while the params are live, so
  // during a transition `devices` still answers the PREVIOUS query. Without it,
  // clearing a filter that matched nothing flashes the marketing empty state —
  // pulling the toolbar out from under the user — before the rows arrive.
  // "No devices yet" is page 1's to say: an empty LATER page is a cursor about to be dropped.
  // A tenant whose only devices are PENDING gets the pending state instead (`devicesEmptyView`).
  const pristineEmpty =
    !isNarrowing && paged.pager.isFirstPage && !params.search && !hasActiveDeviceFilters && devices.length === 0;
  const pendingCount = pendingDeviceCount(fleetFacets);
  const emptyView = devicesEmptyView(pristineEmpty, pendingCount, !!pendingEmptyState);
  const showEmptyState = !!emptyState && emptyView === 'empty';
  const pendingNode = emptyView === 'pending' && pendingCount !== null ? pendingEmptyState?.(pendingCount) : undefined;

  const filterColumns = useMemo(() => {
    const hidden = new Set(hideFilters ?? []);
    // Off, `roomyDirectory` puts SOURCES in the filter window on a desktop, where the table header has no funnel for it
    // beside the customer column (`DevicesTableBody`'s rule). The grid draws a SOURCES dropdown of its own.
    const roomyDirectory = viewMode === 'grid' || (hideColumns?.includes('organization') ?? false);
    return getDeviceFilterColumns(deviceFilters, {
      directoryColumns,
      roomyDirectory,
      statusDisplay,
      statusOptions,
    }).filter(c => !hidden.has(c.key));
  }, [deviceFilters, hideFilters, hideColumns, directoryColumns, viewMode, statusDisplay, statusOptions]);
  // Post-action list refresh is handled centrally: useDeviceActions invalidates
  // the device query roots, so no per-row refetch callback is needed.
  // The row menus disable Remote Control on DENY_ACCESS; only the table has them, and a list without Managed (the
  // Trash) has no row a remote action could reach.
  useRowRemoteAccessPolicies(viewMode !== 'table' || !offersManagedStatus(statusOptions) ? [] : devices);

  const onColumnFiltersChange = useCallback<OnChangeFn<ColumnFiltersState>>(
    updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      handleFilterChange(Object.fromEntries(next.map(f => [f.id, f.value as string[]])));
    },
    [columnFilters, handleFilterChange],
  );

  const {
    isOpen: filterModalOpen,
    open: openFilterModal,
    close: closeFilterModal,
    filterGroups,
    tagFilterKeys,
    handleFilterChange: handleModalFilterChange,
    handleTagsChange: handleModalTagsChange,
    selectedTags,
  } = useTagFilterModal({
    tags: params.tags,
    deviceFilters,
    columns: filterColumns,
    setParams,
  });

  // Built from the declaration the Suspense fallback also reads, so the loading
  // header and the loaded one can't drift apart (see `devices-panel-header`).
  const actions = useMemo<PageActionButton[]>(
    () =>
      buildDevicePanelActions({
        trashHref,
        showAddDevice,
        noOrganizations,
        addCustomerHref: routes.customers.new,
        isCheckingOrganizations,
        accent: showEmptyState && !noOrganizations,
        onAddDevice: () => router.push(addDeviceHref),
      }),
    [trashHref, showAddDevice, showEmptyState, noOrganizations, isCheckingOrganizations, router, addDeviceHref],
  );

  return (
    <DevicesPanelView<Device>
      pageSize={DEVICES_PAGE_SIZE}
      title={title}
      subtitle={subtitle}
      backButton={backButton}
      className={cn(embedded && EMBEDDED_PAGE_OFFSET, className)}
      viewMode={viewMode}
      // Table or tiles shows the same page: the switch keeps the cursor.
      onViewModeChange={setViewMode}
      actions={actions}
      noOrganizations={noOrganizations}
      emptyState={showEmptyState ? emptyState : pendingNode}
      isNarrowing={isNarrowing}
      devices={devices}
      totalCount={filteredCount}
      // The facet query suspends alongside the list, so by the time this renders
      // the facets are already in hand, or failed: nothing is pending on the loaded panel.
      deviceFilters={deviceFilters}
      filterColumns={filterColumns}
      toolbar={{
        searchValue: localSearch,
        onSearchChange: setLocalSearch,
        tags: tagOptions,
        onTagRemove: handleTagRemove,
        onClearAll: handleClearAll,
        onOpenFilterModal: openFilterModal,
        isFilterModalOpen: filterModalOpen,
        onCloseFilterModal: closeFilterModal,
        filterGroups,
        onFilterChange: handleModalFilterChange,
        // At every width: Apply sends what the window was seeded with, so an empty seed cleared the header's filters.
        currentFilters: tableFilters,
        tagFilterKeys,
        selectedTags,
        onTagsChange: handleModalTagsChange,
      }}
      columnFilters={columnFilters}
      onColumnFiltersChange={onColumnFiltersChange}
      gridFilters={tableFilters}
      onGridFiltersChange={handleFilterChange}
      actionsColumn={ACTIONS_COLUMN}
      hideColumns={hideColumns}
      tableLayout={tableLayout}
      // The grid table's height and settings key, the same in the loading form (`devicesTableGridProps`).
      {...devicesTableGridProps(panel)}
      hideFilters={hideFilters}
      statusOptions={statusOptions}
      directoryColumns={directoryColumns}
      emptyMessage={emptyMessage}
      // First · Previous · Next and "21–40 of N devices" above the rows, in the table and the tiles alike.
      metaRow={{ pager: paged.pager, actions: <AutoRefreshControl {...paged.refresh} /> }}
    />
  );
}

/**
 * The device list, in every place it appears: the Devices page, the Trash
 * and the customer devices tab.
 *
 * Tenant Management Phase 2's list (USER and SOURCES) only while
 * `tenant-management-v2` is on: its list query selects fields main's schema has
 * not. While the flags are out, the panel the answer keeps (`drawsNewForm`), in a
 * loading scope: it draws its loading state and asks for nothing.
 */
export function DevicesPanel(props: DevicesPanelProps) {
  const gate = useTenantManagementV2Gate();
  return (
    <LoadingWhen loading={gate === 'loading'}>
      {drawsNewForm(gate) ? <DevicesPanelV2 {...props} /> : <DevicesPanelV1 {...props} />}
    </LoadingWhen>
  );
}

/**
 * The content suspends (its list and facet queries are Relay), so it is wrapped
 * here once rather than at each of the three call sites — they keep passing
 * plain props and stay unaware of the boundary. The error boundary sits OUTSIDE
 * the Suspense one so a failed query renders the panel's own error state instead
 * of escaping to the route-level `error.tsx`.
 */
function DevicesPanelV2(props: DevicesPanelProps) {
  // The list's whole query surface lives in the URL, so the query string is the
  // honest "the user asked for something different" signal — it clears a tripped
  // error boundary without the panel having to reach inside the content that threw.
  const searchParams = useSearchParams();
  const resetKey = searchParams.toString();
  const chrome: DevicesPanelChrome = {
    title: props.title ?? 'Devices',
    subtitle: props.subtitle,
    backButton: props.backButton,
    className: props.className,
    offsetClassName: props.embedded ? EMBEDDED_PAGE_OFFSET : undefined,
  };

  return (
    <ContentErrorBoundary
      resetKey={resetKey}
      label="DevicesPanel"
      // Relay caches a failed query for five minutes, so clearing the boundary
      // alone would rethrow; the device epoch is this surface's `fetchKey`.
      onRetry={bumpDeviceEpoch}
      // The panel's header, back button and view switch are rendered by
      // `DevicesPanelContent`, i.e. inside what just threw — so the fallback
      // redraws that chrome rather than leaving a bare error where a page was.
      fallback={(retry, { isOffline }) => (
        <PageLayout
          title={chrome.title}
          subtitle={chrome.subtitle}
          backButton={chrome.backButton}
          actionsVariant="icon-buttons"
          className={cn(chrome.offsetClassName, chrome.className)}
          contentClassName="flex flex-col"
        >
          {/* `PageError`, not `LoadError`: this fallback has already redrawn the
              whole page, so the failure is page-weight here rather than a card
              inside surviving content. */}
          <PageError {...loadErrorProps(isOffline, "Couldn't load devices.", retry)} />
        </PageLayout>
      )}
    >
      <DevicesPanelBody panel={props} chrome={chrome} />
    </ContentErrorBoundary>
  );
}

interface DevicesPanelChrome {
  title: string;
  subtitle: DevicesPanelProps['subtitle'];
  backButton: DevicesPanelProps['backButton'];
  className: DevicesPanelProps['className'];
  offsetClassName: string | undefined;
}

/** What the list is read with: DEFERRED (`useDeferredQuery`), so it lags the URL while the next page is read. */
interface DevicesPanelQuery {
  filters: DeviceFilterInput;
  /**
   * What the Agent version group counts under (`useDevicesUrlParams`' `outdatedFacetFilters`), deferred with
   * `filters`.
   */
  outdatedFacetFilters: DeviceFilterInput;
  search: string;
  sort: DeviceListSort;
  page: CursorPagerVariables;
  /** The rows on screen are the previous variables' (a narrowing or a page move is being read). */
  isPending: boolean;
}

interface DevicesPanelBodyProps {
  panel: DevicesPanelProps;
  chrome: DevicesPanelChrome;
  viewMode: 'table' | 'grid';
  directory: DirectoryPanelState;
  urlParams: ReturnType<typeof useDevicesUrlParams>;
  /** The list's position in the URL: the footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  query: DevicesPanelQuery;
}

/**
 * The list's URL state and its pager, above the rows' boundaries, so they outlive a read. The gate is read here too, so
 * the count goes out with the list rather than after it. A cursor the server refuses drops to the first page
 * (`StaleCursorBoundary`); any other error goes up to the panel's own boundary unchanged.
 */
function DevicesPanelBody({ panel, chrome }: Pick<DevicesPanelBodyProps, 'panel' | 'chrome'>) {
  const directory = useDirectoryPanelState(panel);
  const prefix = panel.paramPrefix;
  const urlParams = useDevicesUrlParams({
    statusOptions: panel.statusOptions,
    directoryColumns: directory.columns,
    prefix,
  });
  // Back on the server in SaaS mode only: the OSS tenant's list answers `before` with the next page.
  const pager = useCursorPager({
    prefix,
    pageSize: DEVICES_PAGE_SIZE,
    ...PAGED_LISTS.devices,
    resetOn: urlParams.resetOn,
  });
  const { lockedFilters } = panel;
  const filters = useMemo<DeviceFilterInput>(
    () => ({ ...urlParams.filters, ...lockedFilters }),
    [urlParams.filters, lockedFilters],
  );

  // The device queries suspend, and re-suspend whenever their variables change.
  // Deferring the variables makes a filter, search or page change a TRANSITION: React
  // keeps the current rows on screen (dimmed) while the next set loads, instead of
  // dropping the whole panel to its skeleton mid-interaction. The controls
  // themselves still read the live `params`, so a checkbox ticks immediately.
  // The query reads the search from the URL, not the box's debounced value: the URL
  // write that carries a new search drops the cursor in the same navigation, so the
  // two never meet in one request. The sort is deferred with them for the same reason.
  const deferred = useDeferredQuery(filters, urlParams.params.search, pager.variables);
  const liveOutdatedFacetFilters = useMemo<DeviceFilterInput>(
    () => ({ ...urlParams.outdatedFacetFilters, ...lockedFilters }),
    [urlParams.outdatedFacetFilters, lockedFilters],
  );
  const outdatedFacetFilters = useDeferredValue(liveOutdatedFacetFilters);
  const sort = useDeferredValue(urlParams.sort);
  const query: DevicesPanelQuery = {
    filters: deferred.deferredFilters,
    outdatedFacetFilters,
    search: deferred.deferredSearch,
    sort,
    page: deferred.deferredPage,
    isPending: deferred.isPending || sort !== urlParams.sort,
  };
  // The grid where its switch is drawn, the table on a narrower page (`devicesViewMode`).
  const viewMode = devicesViewMode(urlParams.params.viewMode, useContentMdUp());

  return (
    <StaleCursorBoundary cursor={readCursor(query.page)} onStaleCursor={pager.dropCursor}>
      <DevicesPanelRowsBoundary
        panel={panel}
        chrome={chrome}
        viewMode={viewMode}
        directory={directory}
        urlParams={urlParams}
        pager={pager}
        query={query}
      />
    </StaleCursorBoundary>
  );
}

/** The panel's content, with its own boundary: in its scope the reader draws the panel's loading state. */
function DevicesPanelRowsBoundary(props: DevicesPanelBodyProps) {
  return (
    <LoadingSuspense bare label="Loading devices">
      <DevicesPanelBodyReader {...props} />
    </LoadingSuspense>
  );
}

function DevicesPanelBodyReader(props: DevicesPanelBodyProps) {
  if (useLoadingScope()) return <DevicesPanelPending {...props} />;
  return <DevicesPanelContent {...props} />;
}

/**
 * The panel's loading state, drawn by the panel: in a loading scope (an outer one, or its boundary's) it is its own
 * view in `loading`, with no query mounted. Everything here is a prop or a URL value, none of it the device
 * query: the header buttons come from the one declaration the loaded panel reads (`buildDevicePanelActions`), the
 * view switch reflects `?viewMode` (table and grid are different shapes), and the filter toolbar is the real one
 * with empty tags. Only what the request answers draws its loading form: the rows.
 */
function DevicesPanelPending({ panel: props, chrome, viewMode, directory }: DevicesPanelBodyProps) {
  const directoryColumns = directory.pendingColumns;
  const statusDisplay = useDeviceStatusDisplay();
  // The loaded panel's row above the rows: the pager waiting and the auto-refresh picker.
  const { refresh } = useLoadingPagedTable(props.paramPrefix);
  return (
    <DevicesPanelView<Device>
      pageSize={DEVICES_PAGE_SIZE}
      loading
      title={chrome.title}
      subtitle={chrome.subtitle}
      backButton={chrome.backButton}
      className={cn(chrome.offsetClassName, chrome.className)}
      viewMode={viewMode}
      actions={buildDevicePanelActions({
        trashHref: props.trashHref,
        showAddDevice: props.showAddDevice,
        noOrganizations: props.noOrganizations,
        isCheckingOrganizations: props.isCheckingOrganizations,
        addCustomerHref: routes.customers.new,
        disabled: true,
      })}
      devices={NO_ITEMS}
      // The grid's filter row while the facets are out: every column with its static label, holding the row's height.
      filterColumns={getDeviceFilterColumns(null, {
        directoryColumns,
        statusDisplay,
        statusOptions: props.statusOptions,
      })}
      // The loaded table always carries a row-actions column, and it takes real width from the others.
      actionsColumn={props.statusOptions === TRASH_STATUSES ? PENDING_TRASH_ACTIONS_COLUMN : PENDING_ACTIONS_COLUMN}
      hideColumns={props.hideColumns}
      tableLayout={props.tableLayout}
      {...devicesTableGridProps(props)}
      hideFilters={props.hideFilters}
      statusOptions={props.statusOptions}
      directoryColumns={directoryColumns}
      metaRow={{ pager: null, actions: <AutoRefreshControl {...refresh} /> }}
    />
  );
}
