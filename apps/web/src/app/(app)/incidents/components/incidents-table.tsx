'use client';

import { AgentMark, UnifiedSkeleton, LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  GRID_ACTION_BUTTON_CLASS,
  renderDeviceTypeIcon,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  ArrowRightUpIcon,
  Ellipsis01Icon,
  Filter02Icon,
  SearchIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { UnreadNotificationsIndicator } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import {
  ActionsMenuDropdown,
  Button,
  type ColumnDef,
  DataTable,
  FilterModal,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  Input,
  LoadingWhen,
  PageLayout,
  type Row,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
  useToast,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema, formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { graphql, readInlineData, useLazyLoadQuery, useMutation } from 'react-relay';
import type { archiveResolvedInsightsMutation as ArchiveResolvedInsightsMutationType } from '@/__generated__/archiveResolvedInsightsMutation.graphql';
import type {
  incidentsTableQuery as IncidentsTableQueryType,
  InsightFilter,
} from '@/__generated__/incidentsTableQuery.graphql';
import type { insightFacets_filters$key as InsightFacetsKey } from '@/__generated__/insightFacets_filters.graphql';
import { EmptyState, liveColumnMeta, NO_ITEMS, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { DeviceGridCell } from '@/app/components/shared/device-grid-cell';
import { LiveTable } from '@/app/components/shared/live-table';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { type TableLayout, tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { InsightSeverity, InsightStatus, InsightType, NotificationEntityType } from '@/generated/schema-enums';
import { archiveResolvedInsightsMutation } from '@/graphql/insights/archive-resolved-insights-mutation';
import { insightFacetsFragment } from '@/graphql/insights/insight-facets';
import { knownValues } from '@/lib/exhaustive-map';
import { formatDateTime } from '@/lib/format-date';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged, useListRefreshEpoch } from '@/lib/list-refresh';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { pluralize } from '@/lib/pluralize';
import { type IncidentsTab, routes } from '@/lib/routes';
import { multiSelectFilterFn } from '@/lib/table-filters';
import {
  type FacetEntry,
  type FacetOption,
  facetFilter,
  facetToSortedOptions,
} from '../../scripts/shared/utils/facet-options';
import { type MingoAction, mingoActionFor, useFixWithMingo } from '../hooks/use-fix-with-mingo';
import { useLatestIncidentDialogs } from '../hooks/use-incident-dialogs';
import { useIncidentTransitions } from '../hooks/use-incident-transitions';
import { mingoIncidentId } from '../utils/fix-with-mingo-draft';
import {
  ALL_INCIDENT_STATUSES,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUS_LABELS,
  INCIDENT_TYPE_LABELS,
  labelOf,
  WORKING_SET_STATUSES,
} from '../utils/incident-labels';
import { type IncidentRow, toIncidentRow, toTransitionTable } from '../utils/incident-transform';
import { IncidentAssignee } from './incident-assignee';
import { IncidentAssigneeName } from './incident-assignee-name';
import { IncidentSeverityTag, IncidentStatusTag } from './incident-tags';
import { INCIDENT_COLUMNS, INCIDENT_GRID_SIZES } from './incidents-table-columns';
import { type IncidentsTablePlace, incidentsTableSettings } from './incidents-table-settings';
import { archiveResolvedAction, INCIDENT_TAB_VIEWS } from './incidents-tabs';
import { SnoozeIncidentModal } from './snooze-incident-modal';
import { transitionMenuItems } from './transition-menu-items';

const PAGE_SIZE = 20;

/**
 * One page of incidents per request, its cursor in the URL (no `@connection`: a cursor from a link must read exactly
 * its page). `insights` pages back on the server (`last` / `before`, `PAGED_LISTS.insights`) and carries no count of
 * its own: the range's total is the facets' `filteredCount`.
 *
 * The filter facets (`insightFilters`) ride the SAME operation, so each filter interaction is a single round-trip and
 * the dropdown options update atomically with the rows; a page move asks for them again with the same filter (the
 * same answer). Facet semantics: the backend excludes each facet's OWN field when narrowing, so a group's options
 * never vanish while the user multi-selects within it, and `filteredCount` is the total under the full filter.
 * `unreadNotificationCount` sits beside the shared row fragment, not in it: only this table draws a row's unread count.
 */
const incidentsTableQuery = graphql`
  query incidentsTableQuery(
    $filter: InsightFilter
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insights(filter: $filter, search: $search, first: $first, after: $after, last: $last, before: $before) {
      edges {
        node {
          ...insightRowFields_insight
          unreadNotificationCount
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $filter, search: $search) {
      ...insightFacets_filters
    }
    ...insightTransitions_query
  }
`;

/**
 * TanStack's column-filter state as `useDataTable` hands it back. Declared
 * structurally rather than imported: @tanstack/react-table is the core library's
 * dependency, not this app's.
 */
type ColumnFilterState = { id: string; value: unknown }[];

/**
 * A row plus everything its Mingo button draws. It rides IN the row data rather
 * than in the column defs on purpose: `DataTableRow` is memoized on the row
 * object, which TanStack keeps stable across column changes, so a cell reading
 * any value from the columns' closure keeps showing what it saw first. The
 * `rows` memo below rebuilds on every input of the action.
 */
interface IncidentTableRow extends IncidentRow {
  mingoAction: MingoAction;
  /** The viewer's unread notifications about the incident: only this table's query selects it. */
  unreadNotificationCount?: number;
}

/**
 * Dropdown options for an enum facet, labelled with this app's names so the
 * dropdown matches the cells; server order is kept. (The customer facet keeps
 * the server label — the organization name — via `facetToSortedOptions`.)
 */
function enumFacetOptions(facet: readonly FacetEntry[], labels: Record<string, string>): FacetOption[] {
  return facet.map(f => ({ id: f.value, label: labelOf(labels, f.value), value: f.value, count: f.count }));
}

/**
 * The line under the status tag. A NEW incident shows its age ("4 minutes"),
 * a snoozed one when it comes back; everything else the detection time — the
 * API has no status-changed timestamp yet.
 */
function statusTime(row: IncidentRow): string {
  // A row still being read has no time: its line draws its bar.
  if (!row.detectedAt) return '';
  if (row.status === InsightStatus.NEW) {
    return formatRelativeTime(row.detectedAt);
  }
  if (row.status === InsightStatus.SNOOZED && row.snoozedUntil) {
    return formatDateTime(row.snoozedUntil);
  }
  return formatDateTime(row.detectedAt);
}

/** The filter options each filterable column offers (the facets of the current answer). */
interface IncidentColumnOptions {
  type: FacetOption[];
  customer: FacetOption[];
  severity: FacetOption[];
  status: FacetOption[];
  assignee: FacetOption[];
}

interface IncidentColumnsInput {
  /** The facets; `null` while loading (the funnels are pending). */
  options: IncidentColumnOptions | null;
  deviceScoped: boolean;
  statusLocked: boolean;
  readOnly: boolean;
  /** The row's transitions menu; `grid`: with the bare trigger of a grid table's action column. */
  renderRowActions: (row: IncidentRow, grid: boolean) => ReactNode;
}

/**
 * The table's columns: the loaded table and its loading state draw the same ones.
 *
 * Each data column states what the grid layout reads beside the card rows' `meta.width`: a `size` in px, a `minSize`
 * where the cell holds more than text, a one-line `gridCell` and a `label` for the gear's menu. The three row actions
 * are action columns there, kept by hand: the card rows drop two of them below `md`, which `actionColumn()` would not.
 */
function incidentColumns({
  options,
  deviceScoped,
  statusLocked,
  readOnly,
  renderRowActions,
}: IncidentColumnsInput): ColumnDef<IncidentTableRow>[] {
  // The Device column filters by CUSTOMER (its second line): the API has no
  // device facet, and a customer narrows the fleet the way a technician does.
  const deviceColumn: ColumnDef<IncidentTableRow> = {
    accessorKey: 'organizationId',
    header: INCIDENT_COLUMNS.device.header,
    cell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentDeviceCell row={row.original} />,
    enableSorting: false,
    filterFn: multiSelectFilterFn,
    size: INCIDENT_GRID_SIZES.device,
    minSize: GRID_MIN_WIDTH.icon,
    meta: liveColumnMeta(INCIDENT_COLUMNS.device, {
      label: 'Device',
      filter: facetFilter(options?.customer),
      gridCell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentDeviceGridCell row={row.original} />,
    }),
  };
  const columns: ColumnDef<IncidentTableRow>[] = [
    {
      accessorKey: 'type',
      header: INCIDENT_COLUMNS.incident.header,
      cell: ({ row }: { row: Row<IncidentTableRow> }) => (
        <div className="flex min-w-0 flex-col justify-center gap-[var(--spacing-system-xxs)]">
          {/* The unread count beside the title, not in the open column: that one is dropped on a narrow page. */}
          <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
            <div className="min-w-0 flex-1">
              <TruncateText>{row.original.title ?? ''}</TruncateText>
            </div>
            <IncidentUnreadIndicator row={row.original} />
          </div>
          {/* The Status column is hidden below lg; its time line moves under the title. */}
          <div className="hidden min-w-0 content-lg:block">
            <TruncateText variant="h6" tone="secondary">
              {row.original.type ? labelOf(INCIDENT_TYPE_LABELS, row.original.type) : ''}
            </TruncateText>
          </div>
          <div className="min-w-0 content-lg:hidden">
            <TruncateText variant="h6" tone="secondary">
              {statusTime(row.original)}
            </TruncateText>
          </div>
        </div>
      ),
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      size: INCIDENT_GRID_SIZES.incident,
      meta: liveColumnMeta(INCIDENT_COLUMNS.incident, {
        label: 'Incident',
        filter: facetFilter(options?.type),
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentTitleGridCell row={row.original} />,
      }),
    },
    ...(deviceScoped ? [] : [deviceColumn]),
    {
      accessorKey: 'severity',
      header: INCIDENT_COLUMNS.severity.header,
      // The cell is a column flexbox, so a bare Tag stretches to the column
      // width — `items-start` keeps it at its own width, as in the Status cell.
      cell: ({ row }: { row: Row<IncidentTableRow> }) => (
        <div className="flex flex-col items-start">
          <IncidentSeverityTag severity={row.original.severity} />
        </div>
      ),
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      size: INCIDENT_GRID_SIZES.severity,
      meta: liveColumnMeta(INCIDENT_COLUMNS.severity, {
        label: 'Severity',
        filter: facetFilter(options?.severity),
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => (
          <DataTable.Cell tag={<IncidentSeverityTag severity={row.original.severity} />} />
        ),
      }),
    },
    {
      accessorKey: 'status',
      header: INCIDENT_COLUMNS.status.header,
      cell: ({ row }: { row: Row<IncidentTableRow> }) => (
        <div className="flex min-w-0 flex-col items-start justify-center gap-[var(--spacing-system-xxs)]">
          <IncidentStatusTag status={row.original.status} />
          <TruncateText variant="h6" tone="secondary">
            {statusTime(row.original)}
          </TruncateText>
        </div>
      ),
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      size: INCIDENT_GRID_SIZES.status,
      meta: liveColumnMeta(INCIDENT_COLUMNS.status, {
        label: 'Status',
        // A single-status tab has no status to filter by.
        ...(statusLocked ? {} : { filter: facetFilter(options?.status) }),
        // The tag, then the status time a card row prints under it.
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => (
          <DataTable.Cell
            tag={<IncidentStatusTag status={row.original.status} />}
            secondary={statusTime(row.original)}
          />
        ),
      }),
    },
    {
      id: INCIDENT_COLUMNS.assignee.id,
      accessorFn: (row: IncidentTableRow) => row.assignee?.id,
      header: INCIDENT_COLUMNS.assignee.header,
      cell: ({ row }: { row: Row<IncidentTableRow> }) => (
        <div className="flex min-w-0 items-center">
          {readOnly ? (
            <IncidentAssigneeName assignee={row.original.assignee} />
          ) : (
            <IncidentAssignee incident={row.original} />
          )}
        </div>
      ),
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      // Rightmost filterable column: anchor the dropdown to the right edge so it
      // never flips placement (start↔end) on open/close. The cell is one line already: the grid draws the same one.
      size: INCIDENT_GRID_SIZES.assignee,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(INCIDENT_COLUMNS.assignee, {
        label: 'Assigned',
        filter: { ...facetFilter(options?.assignee), placement: 'bottom-end' },
      }),
    },
    {
      id: INCIDENT_COLUMNS.actions.id,
      cell: ({ row }: { row: Row<IncidentTableRow> }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          {renderRowActions(row.original, false)}
        </div>
      ),
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(INCIDENT_COLUMNS.actions, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderRowActions(row.original, true)}
          </div>
        ),
      }),
    },
    {
      // The Mingo button, as `mingoActionFor` decides it (see `IncidentTableRow`
      // for why the cell reads nothing but the row).
      id: INCIDENT_COLUMNS.mingo.id,
      cell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentMingoCell row={row.original} />,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(INCIDENT_COLUMNS.mingo, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentMingoCell row={row.original} grid />,
      }),
    },
    {
      id: 'open',
      cell: ({ row }: { row: Row<IncidentTableRow> }) => <IncidentOpenCell row={row.original} />,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(INCIDENT_COLUMNS.open, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<IncidentTableRow> }) => (
          <OpenRowButton
            grid
            label="Open in new tab"
            onClick={openInNewTab(routes.incidents.details(row.original.id))}
          />
        ),
      }),
    },
  ];
  return readOnly
    ? columns.filter(column => column.id !== INCIDENT_COLUMNS.actions.id && column.id !== INCIDENT_COLUMNS.mingo.id)
    : columns;
}

/** The viewer's unread notifications about the incident, opening them on the notifications page. Nothing at 0. */
function IncidentUnreadIndicator({ row }: { row: IncidentTableRow }) {
  const count = row.unreadNotificationCount ?? 0;
  return (
    <UnreadNotificationsIndicator
      count={count}
      href={
        count > 0
          ? routes.notifications({
              entity: { type: NotificationEntityType.INSIGHT, id: row.insightId, name: row.title },
            })
          : undefined
      }
    />
  );
}

/** The device (its type icon and name) over its customer; each part its own loading form while the row is read. */
function IncidentDeviceCell({ row }: { row: IncidentTableRow }) {
  const loading = useLoadingScope() && !row.deviceName;
  return (
    <div className="flex min-w-0 flex-col justify-center gap-[var(--spacing-system-xxs)]">
      <div className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
        {loading ? (
          <UnifiedSkeleton className="size-6 shrink-0 rounded" />
        ) : (
          renderDeviceTypeIcon(row.deviceType ?? undefined, 'size-6 shrink-0 text-ods-text-secondary')
        )}
        <div className="min-w-0 flex-1">
          <TruncateText>{row.deviceName ?? ''}</TruncateText>
        </div>
      </div>
      {(loading || row.organizationName) && (
        <TruncateText variant="h6" tone="secondary">
          {row.organizationName ?? ''}
        </TruncateText>
      )}
    </div>
  );
}

/**
 * The Incident column in the grid: the title, the incident's type after it, and the unread count at the end of the
 * line. The status time a narrow card row prints under the title has its own column here, at every width.
 */
function IncidentTitleGridCell({ row }: { row: IncidentTableRow }) {
  return (
    <DataTable.Cell
      text={row.title ?? ''}
      secondary={row.type ? labelOf(INCIDENT_TYPE_LABELS, row.type) : undefined}
      // Nothing at 0: an empty mark would still take its gap at the end of the line.
      trailing={(row.unreadNotificationCount ?? 0) > 0 ? <IncidentUnreadIndicator row={row} /> : undefined}
    />
  );
}

/**
 * The Device column in the grid: the device's type icon and its name, then its customer on the same line (the part a
 * narrow column cuts).
 */
function IncidentDeviceGridCell({ row }: { row: IncidentTableRow }) {
  return (
    <DeviceGridCell name={row.deviceName} deviceType={row.deviceType} detail={row.organizationName || undefined} />
  );
}

/**
 * The Mingo button, as `mingoActionFor` decides it. While the row is read it is drawn real, and inert. `grid`: the
 * bare 40px button of a grid table's action column, where a card row draws the outlined one.
 */
function IncidentMingoCell({ row, grid = false }: { row: IncidentTableRow; grid?: boolean }) {
  const inScope = useLoadingScope();
  const action = inScope ? undefined : row.mingoAction;
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={action?.onClick}
        variant={grid ? 'transparent' : 'outline'}
        size="icon"
        leftIcon={<AgentMark agent="mingo" className="size-5" />}
        aria-label={action?.label ?? 'Mingo'}
        title={action?.label}
        disabled={action ? action.disabled : true}
        loading={action?.loading}
        className={grid ? GRID_ACTION_BUTTON_CLASS : 'bg-ods-card'}
      />
    </div>
  );
}

/** Opens the incident in a new tab. While the row is read the button is drawn real, and inert. */
function IncidentOpenCell({ row }: { row: IncidentTableRow }) {
  const loading = useLoadingScope();
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={loading ? undefined : openInNewTab(routes.incidents.details(row.id))}
        variant="outline"
        size="icon"
        leftIcon={<ArrowRightUpIcon className="size-5" />}
        aria-label="Open in new tab"
        className="bg-ods-card"
        disabled={loading}
      />
    </div>
  );
}

// ----------------------------------------------------------------
// Inner content — Relay hooks, must live inside Suspense
// ----------------------------------------------------------------

interface IncidentsTableContentProps {
  backendFilters: InsightFilter;
  /** The rows only open: no assignee picker, no row menu, no Mingo button. */
  readOnly: boolean;
  /** Deferred — the URL's search (never the box's: see `IncidentsList`). */
  search: string;
  tableFilters: Record<string, string[]>;
  /**
   * True while the deferred query variables lag the live filter/search/page state
   * (a refetch is in flight and the rows on screen are the previous result) —
   * guards the empty state so it never flashes on stale data, and holds the pager.
   */
  isPending: boolean;
  onFilterChange: (filters: Record<string, string[]>) => void;
  onEmptyChange: (isEmpty: boolean) => void;
  /** The caller has hidden its toolbar for an empty list (`onEmptyChange(true)` has landed). */
  toolbarHidden: boolean;
  mobileFilterOpen: boolean;
  onMobileFilterClose: () => void;
  stickyHeaderOffset: string;
  /**
   * The list is one device's (the device page's Incidents tab): the Device
   * column and its Customer filter go, since every row names the same machine
   * and so the same customer.
   */
  deviceScoped: boolean;
  /**
   * The statuses this list covers — a status tab's, or every status for the
   * device tab and Standalone Findings. The Status filter offers only these, and
   * none at all for a single-status tab (Snoozed, Archived), where every row has
   * the same one.
   */
  statuses: readonly InsightStatus[];
  /** What a list with no incidents at all shows in place of the table. */
  emptyState: ReactNode;
  /** In a loading scope (the page's feature flag unanswered) the list reads nothing: the table draws itself empty. */
  scoped: boolean;
  /** The table the `data-table-grid` flag picks. */
  tableLayout: TableLayout;
  /** Where the table is drawn: its saved grid layout, and whether it fills the page's height. */
  place: IncidentsTablePlace;
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred — the page variables to spread into the query (lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
  /** The list's URL prefix (the device tab's `incidents`): its auto-refresh interval sits beside its other params. */
  paramPrefix?: string;
}

/**
 * The grid table's height and settings for where it is drawn. On the Incidents page the table is the page's main
 * content: it takes the height the page leaves and scrolls inside itself. In a device's tab it is a section of a page
 * that scrolls, so it states no height. A cards table reads neither.
 */
function tableLayoutProps(tableLayout: TableLayout, place: IncidentsTablePlace) {
  return {
    layout: tableLayout,
    maxHeight: place === 'page' ? ('fill' as const) : undefined,
    settings: incidentsTableSettings(place),
  };
}

/** The transitions menu's trigger in a grid table's action column: the bare 40px button. */
const GRID_ACTIONS_TRIGGER = (
  <Button
    variant="transparent"
    size="icon"
    leftIcon={<Ellipsis01Icon className="h-5 w-5" />}
    aria-label="More actions"
    className={GRID_ACTION_BUTTON_CLASS}
  />
);

/**
 * The incidents table, with its own boundary: in its scope the reader draws its own loading form. A cursor the server
 * refuses drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 */
function IncidentsTableContent(props: IncidentsTableContentProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <IncidentsTableContentLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard), under the
 * stale-cursor boundary above. */
function IncidentsTableContentLoading(props: IncidentsTableContentProps) {
  return (
    <LoadingSuspense bare gated={props.scoped} label="Loading incidents">
      <IncidentsTableContentReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentsTableContentReader(props: IncidentsTableContentProps) {
  const controls = useLoadingPagedTable(props.paramPrefix);
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read:
  // the live table with no rows yet (funnels pending, no row to act on), its body and range drawing themselves, the
  // pager drawn, waiting, and the auto-refresh picker.
  if (useLoadingScope()) {
    return (
      <LiveTable
        columns={incidentColumns({
          options: null,
          deviceScoped: props.deviceScoped,
          statusLocked: props.statuses.length === 1,
          readOnly: props.readOnly,
          renderRowActions: () => null,
        })}
        pageSize={PAGE_SIZE}
        stickyHeaderOffset={props.stickyHeaderOffset}
        {...tableLayoutProps(props.tableLayout, props.place)}
        {...controls}
      />
    );
  }
  return <IncidentsTableContentLive {...props} />;
}

/**
 * The page the URL names, its pager and the auto-refresh. A transition, an assignment or Archive Resolved changes which
 * incidents the page holds and the facets' counts, which is the server's answer: the page is read again (a paged
 * query has no connection to edit).
 */
function IncidentsTableContentLive({
  backendFilters,
  readOnly,
  search,
  tableFilters,
  isPending,
  onFilterChange,
  onEmptyChange,
  toolbarHidden,
  mobileFilterOpen,
  onMobileFilterClose,
  stickyHeaderOffset,
  deviceScoped,
  statuses,
  emptyState,
  tableLayout,
  place,
  pager,
  pageVariables,
  paramPrefix,
}: IncidentsTableContentProps) {
  const { toast } = useToast();
  const mingoControls = useFixWithMingo();

  // One round-trip per interaction: the filter facets (`insightFilters`) ride the
  // list operation — see the query docstring for the facet semantics.
  const retryKey = useRetryKey();
  // Archive Resolved, an assignment, or a transition on the incident's own page marks the list changed: the page is
  // read again.
  const changed = useListRefreshEpoch('insights');
  const variables: IncidentsTableQueryType['variables'] = {
    filter: backendFilters,
    search: search || null,
    ...pageVariables,
  };
  const queryData = useLazyLoadQuery<IncidentsTableQueryType>(incidentsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<IncidentsTableQueryType>(incidentsTableQuery, variables);
  const { edges, pageInfo } = queryData.insights;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: paramPrefix, refetch, isPending });

  // Manual memos on purpose: TanStack compares `data` by identity, so `rows`
  // must only change when an input does — and `incidents` is its stable input.
  const incidents = useMemo<(IncidentRow & { unreadNotificationCount: number })[]>(
    () =>
      edges.flatMap(edge =>
        edge?.node ? [{ ...toIncidentRow(edge.node), unreadNotificationCount: edge.node.unreadNotificationCount }] : [],
      ),
    [edges],
  );
  // Which rows already have a chat: their button reopens it instead of starting one.
  const mingoSessions = useLatestIncidentDialogs(readOnly ? [] : incidents.map(mingoIncidentId));
  const rows = useMemo<IncidentTableRow[]>(
    () =>
      incidents.map(row => ({
        ...row,
        mingoAction: mingoActionFor(row, mingoSessions[mingoIncidentId(row)], mingoControls),
      })),
    [incidents, mingoSessions, mingoControls],
  );

  const facets = readInlineData<InsightFacetsKey>(insightFacetsFragment, queryData.insightFilters);
  const typeOptions = enumFacetOptions(facets.types, INCIDENT_TYPE_LABELS);
  const severityOptions = enumFacetOptions(facets.severities, INCIDENT_SEVERITY_LABELS);
  const statusLocked = statuses.length === 1;
  const inScope = new Set<string>(statuses);
  const scopedStatusFacet = facets.statuses.filter(option => inScope.has(option.value));
  const statusOptions = enumFacetOptions(scopedStatusFacet, INCIDENT_STATUS_LABELS);
  const customerOptions = facetToSortedOptions(facets.organizationIds);
  const assigneeOptions = facetToSortedOptions(facets.assigneeIds);
  const filteredCount = facets.filteredCount ?? undefined;
  // The status facet is narrowed by every filter EXCEPT status, so it counts the
  // list's statuses even where the default leaves some out — ARCHIVED on the
  // device tab and Standalone Findings: a device whose incidents are all filed
  // away has "no rows" but is not empty, and keeps the filters. Counting only the list's own statuses is
  // what makes a status tab empty when that status is.
  const hasAnyIncident = scopedStatusFacet.some(option => option.count > 0);

  // A transition can take a row out of this list (Snooze on Current, Reopen on
  // Archived) and moves the counts it was aggregated into, while its payload
  // rewrites only the one record. Read the page on screen again — the same
  // cursor, so the reader stays where they are — and its facets with it.
  // Imperative on purpose: a failed refresh toasts, where a failed render-time
  // refetch would swap the tab for the error card.
  const refreshAfterTransition = () => {
    refetch().catch((error: Error) => {
      toast({
        title: 'Error',
        description: getRelayErrorMessage(error, 'Failed to refresh incidents'),
        variant: 'destructive',
      });
    });
  };

  const { transition, snoozeTarget, cancelSnooze, confirmSnooze, isMutating, isSnoozing } =
    useIncidentTransitions(refreshAfterTransition);
  const transitionTable = toTransitionTable(queryData);

  const columns = useMemo<ColumnDef<IncidentTableRow>[]>(
    () =>
      incidentColumns({
        options: {
          type: typeOptions,
          customer: customerOptions,
          severity: severityOptions,
          status: statusOptions,
          assignee: assigneeOptions,
        },
        deviceScoped,
        statusLocked,
        readOnly,
        renderRowActions: (row: IncidentRow, grid: boolean) => {
          const items = transitionMenuItems(row, transitionTable, transition, isMutating);
          if (items.length === 0) return null;
          return <ActionsMenuDropdown groups={[{ items }]} customTrigger={grid ? GRID_ACTIONS_TRIGGER : undefined} />;
        },
      }),
    [
      transition,
      transitionTable,
      isMutating,
      typeOptions,
      customerOptions,
      severityOptions,
      statusOptions,
      assigneeOptions,
      deviceScoped,
      statusLocked,
      readOnly,
    ],
  );

  const filterGroups = [
    { id: INCIDENT_COLUMNS.incident.id, title: 'Category', options: typeOptions },
    ...(deviceScoped ? [] : [{ id: INCIDENT_COLUMNS.device.id, title: 'Customer', options: customerOptions }]),
    { id: INCIDENT_COLUMNS.severity.id, title: 'Severity', options: severityOptions },
    ...(statusLocked ? [] : [{ id: INCIDENT_COLUMNS.status.id, title: 'Status', options: statusOptions }]),
    { id: INCIDENT_COLUMNS.assignee.id, title: 'Assigned', options: assigneeOptions },
  ];

  const columnFilters = useMemo(
    () =>
      Object.entries(tableFilters)
        .filter(([, value]) => value && value.length > 0)
        .map(([id, value]) => ({ id, value })),
    [tableFilters],
  );

  const handleColumnFiltersChange = useCallback(
    // TanStack's updater signature: either the next state or a reducer over it.
    (updater: ColumnFilterState | ((prev: ColumnFilterState) => ColumnFilterState)) => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const nextFilters: Record<string, string[]> = {};
      for (const f of next) {
        nextFilters[f.id] = Array.isArray(f.value) ? (f.value as string[]) : [String(f.value)];
      }
      onFilterChange(nextFilters);
    },
    [columnFilters, onFilterChange],
  );

  const table = useDataTable<IncidentTableRow>({
    data: rows,
    columns,
    getRowId: (row: IncidentTableRow) => row.id,
    enableSorting: false,
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange: handleColumnFiltersChange,
  });

  const hasActiveFilters = Object.values(tableFilters).some(values => values.length > 0);
  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager, so First stays reachable.
  const showEmptyState =
    !search && !hasActiveFilters && !isPending && pager.isFirstPage && rows.length === 0 && !hasAnyIncident;

  // Before paint, so the caller's toolbar goes in the same frame as the rows.
  useLayoutEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    // The empty state fills the space below it, measured as it mounts: wait for the
    // toolbar above to go, or it lays out lower, then jumps.
    return toolbarHidden ? emptyState : null;
  }

  return (
    <>
      <LiveTable
        isPending={isPending}
        table={table}
        pageSize={PAGE_SIZE}
        stickyHeaderOffset={stickyHeaderOffset}
        totalCount={filteredCount}
        emptyState={oneLineEmptyState(
          search
            ? `No incidents found matching "${search}". Try adjusting your search.`
            : 'No incidents found. Try adjusting your filters.',
        )}
        rowHref={(row: IncidentTableRow) => routes.incidents.details(row.id)}
        {...tableLayoutProps(tableLayout, place)}
        pager={paged.pager}
        refresh={paged.refresh}
      />

      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={onMobileFilterClose}
        filterGroups={filterGroups}
        onFilterChange={onFilterChange}
        currentFilters={tableFilters}
      />

      {/* Keyed on the target so the picker starts fresh for every incident. */}
      <SnoozeIncidentModal
        key={snoozeTarget?.id ?? 'closed'}
        open={snoozeTarget !== null}
        onOpenChange={open => !open && cancelSnooze()}
        onConfirm={confirmSnooze}
        isPending={isSnoozing}
      />
    </>
  );
}

// ----------------------------------------------------------------
// Shared list + outer shells (URL state, layout)
// ----------------------------------------------------------------

/** The filter selections as they sit in the URL, whatever each shell names the params. */
interface IncidentSelections {
  type: string[];
  organizationId: string[];
  severity: string[];
  status: string[];
  assigneeId: string[];
}

interface IncidentsListProps {
  selections: IncidentSelections;
  /** The URL's search: what the query reads. */
  search: string;
  onSearchChange: (value: string) => void;
  onSelectionsChange: (selections: IncidentSelections) => void;
  machineId?: string;
  /** Only the findings no incident group holds. */
  standaloneOnly?: boolean;
  /** The statuses the list covers (see `IncidentsTableContent`) — a module constant: the filter memo keys on it. */
  statuses: readonly InsightStatus[];
  /** The statuses listed while none is chosen; all of `statuses` when omitted. A module constant too. */
  defaultStatuses?: readonly InsightStatus[];
  emptyState: ReactNode;
  /**
   * The URL prefix of the list's params, the pager's among them (the device tab's `incidents`); none on the Incidents
   * page. The caller's filter params carry the same prefix and drop the pager's cursor in the same URL write.
   */
  paramPrefix?: string;
}

/**
 * Toolbar + table over URL state the caller owns — what the page tabs and the device tab share — one page at a time
 * with First · Prev · Next, the pager beside the caller's params in the URL.
 */
function IncidentsList({
  selections,
  search,
  onSearchChange,
  onSelectionsChange,
  machineId,
  standaloneOnly = false,
  statuses,
  defaultStatuses = statuses,
  emptyState,
  paramPrefix,
}: IncidentsListProps) {
  // Local search input keeps typing responsive; the shared hook debounces it to
  // the URL param and guards the back/forward sync-down against clobbering typing.
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(search, onSearchChange, 300);

  const [isEmpty, setIsEmpty] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  const deviceScoped = machineId !== undefined;
  // Which table is drawn (`data-table-grid`). Until the flag answers the table is in a loading scope.
  const tableGate = useTableGridGate();
  const gateLoading = tableGate === 'loading';
  // In a loading scope (the page's feature flag unanswered, or the table's) the list reads nothing: the table draws
  // itself empty.
  const scoped = useLoadingScope() || gateLoading;

  // URL params are untyped strings — keep only real enum members (and, for
  // status, only the list's own; none on a single-status tab, which has no
  // control to clear one), and hand the SAME narrowed arrays to the server
  // filter and to the table's column state, so a stray `?status=BOGUS` cannot
  // empty the table client-side. With no status chosen the list shows
  // `defaultStatuses`.
  // One memo for both: `useDeferredQuery` compares `backendFilters` by identity.
  // The deps are the arrays, not `selections`, which the caller rebuilds every render.
  const { type, organizationId, severity, status, assigneeId } = selections;
  // The safety net for a cursor issued under other filters: the URL's narrowing, as the caller's params hold it.
  const pager = useCursorPager({
    prefix: paramPrefix,
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.insights,
    resetOn: JSON.stringify({ search, type, organizationId, severity, status, assigneeId }),
  });
  const { backendFilters, tableFilters } = useMemo(() => {
    const types = knownValues(InsightType, type);
    const severities = knownValues(InsightSeverity, severity);
    const chosenStatuses =
      statuses.length > 1 ? knownValues(InsightStatus, status).filter(value => statuses.includes(value)) : [];
    const filter: InsightFilter = {
      statuses: chosenStatuses.length > 0 ? chosenStatuses : [...defaultStatuses],
      ...(types.length > 0 && { types }),
      ...(severities.length > 0 && { severities }),
      ...(organizationId.length > 0 && { organizationIds: organizationId }),
      ...(assigneeId.length > 0 && { assigneeIds: assigneeId }),
      ...(machineId !== undefined && { machineIds: [machineId] }),
      ...(standaloneOnly && { ungroupedOnly: true }),
    };
    return {
      backendFilters: filter,
      tableFilters: { type: types, organizationId, severity: severities, status: chosenStatuses, assigneeId },
    };
  }, [type, organizationId, severity, status, assigneeId, machineId, standaloneOnly, statuses, defaultStatuses]);

  // Deferred query variables, page included: on a filter/search/page interaction the table keeps
  // rendering the current rows while the refetch is in flight, instead of
  // dropping to the Suspense skeleton. The dropdown state (`tableFilters`) stays
  // live so the checkboxes respond instantly. The query reads the search from the
  // URL, not the box's debounced value: the URL write that carries a new search
  // drops the cursor in the same navigation, so the two never meet in one request.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    backendFilters,
    search,
    pager.variables,
  );

  const handleFilterChange = (columnFilters: Record<string, string[]>) => {
    onSelectionsChange({
      type: columnFilters.type || [],
      organizationId: columnFilters.organizationId || [],
      severity: columnFilters.severity || [],
      status: columnFilters.status || [],
      assigneeId: columnFilters.assigneeId || [],
    });
    // In the device tab the top of `main` is the device header, above the filter just changed.
    if (!deviceScoped) {
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  return (
    <div className="flex flex-col" style={containerStyle}>
      {!isEmpty && (
        <div
          ref={toolbarRef}
          className="sticky top-0 z-20 -mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] flex gap-[var(--spacing-system-xs)] bg-ods-bg px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]"
        >
          <Input
            userValue
            placeholder="Search for Incidents"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            startAdornment={<SearchIcon className="size-4 content-md:size-6" />}
          />
          <Button
            variant="outline"
            size="icon"
            className="content-md:hidden"
            onClick={() => setMobileFilterOpen(true)}
            aria-label="Open filters"
            leftIcon={<Filter02Icon className="text-ods-text-primary" />}
          />
        </div>
      )}

      <LoadingWhen loading={gateLoading}>
        <IncidentsTableContent
          scoped={scoped}
          readOnly={standaloneOnly}
          backendFilters={deferredFilters}
          search={deferredSearch}
          tableFilters={tableFilters}
          isPending={isPending}
          onFilterChange={handleFilterChange}
          onEmptyChange={setIsEmpty}
          toolbarHidden={isEmpty}
          mobileFilterOpen={mobileFilterOpen}
          onMobileFilterClose={() => setMobileFilterOpen(false)}
          stickyHeaderOffset={stickyHeaderOffset}
          deviceScoped={deviceScoped}
          statuses={statuses}
          emptyState={emptyState}
          tableLayout={tableLayoutFor(tableGate)}
          place={deviceScoped ? 'device' : 'page'}
          pager={pager}
          pageVariables={deferredPage}
          paramPrefix={paramPrefix}
        />
      </LoadingWhen>
    </div>
  );
}

/** The Incidents page's filter params — see the page for why it declares them too. */
export const INCIDENT_FILTER_PARAMS = defineParamSchema({
  search: { type: 'string', default: '' },
  type: { type: 'array', default: [] },
  organizationId: { type: 'array', default: [] },
  severity: { type: 'array', default: [] },
  status: { type: 'array', default: [] },
  assigneeId: { type: 'array', default: [] },
});

/** Every filter param at its default — keyed to the schema, so a param missing here fails tsc. */
export const NO_INCIDENT_FILTERS = {
  search: '',
  type: [],
  organizationId: [],
  severity: [],
  status: [],
  assigneeId: [],
} satisfies Record<keyof typeof INCIDENT_FILTER_PARAMS, unknown>;

/**
 * One tab of the Incidents page. It owns the query string's filter params and the pager's (`cursor`, `page`,
 * `refresh`), unprefixed: a change to the search or a funnel drops the cursor in the SAME URL write (one history entry
 * on page 2+, so Back returns to the old view).
 */
export function IncidentsTable({ tab }: { tab: IncidentsTab }) {
  const { toast } = useToast();
  const view = INCIDENT_TAB_VIEWS[tab];
  const EmptyIcon = view.icon;
  const { params, setParam, setParams } = useApiParams(INCIDENT_FILTER_PARAMS, {
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });

  const [confirmArchive, setConfirmArchive] = useState(false);
  const [commitArchiveResolved, isArchiving] = useMutation<ArchiveResolvedInsightsMutationType>(
    archiveResolvedInsightsMutation,
  );

  const archiveResolved = () => {
    commitArchiveResolved({
      variables: {},
      onCompleted: ({ archiveResolvedInsights: count }) => {
        setConfirmArchive(false);
        // The sweep updates no record the store can see: every incidents list reads its page and its counts again.
        markListChanged('insights');
        toast({
          title: count > 0 ? 'Resolved incidents archived' : 'Nothing to archive',
          description:
            count > 0
              ? `${pluralize(count, 'incident')} ${count === 1 ? 'was' : 'were'} moved to Archived Incidents.`
              : 'There are no resolved incidents.',
          variant: count > 0 ? 'success' : 'default',
        });
      },
      onError: error => {
        toast({
          title: 'Error',
          description: getRelayErrorMessage(error, 'Failed to archive resolved incidents'),
          variant: 'destructive',
        });
      },
    });
  };

  return (
    <PageLayout
      title={view.title}
      actions={view.archiveResolved ? [archiveResolvedAction(() => setConfirmArchive(true))] : undefined}
      actionsVariant="icon-buttons"
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <IncidentsList
        selections={params}
        search={params.search}
        onSearchChange={value => setParam('search', value)}
        onSelectionsChange={setParams}
        statuses={view.statuses}
        defaultStatuses={view.defaultStatuses}
        standaloneOnly={tab === 'standalone'}
        emptyState={<EmptyState icon={<EmptyIcon />} title={view.empty.title} description={view.empty.description} />}
      />
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Archive Resolved Incidents"
        description="Every resolved incident moves to Archived Incidents — not only the ones on screen. You can unarchive any of them from there."
        confirmLabel="Archive Resolved"
        cancelLabel="Close"
        isPending={isArchiving}
        onConfirm={archiveResolved}
      />
    </PageLayout>
  );
}

interface DeviceIncidentsTableProps {
  /** Raw `Machine.machineId` — what `InsightFilter.machineIds` takes. */
  machineId: string;
  emptyState: ReactNode;
}

/**
 * The device tab's URL prefix: its params share the query string with the device page's own (`id`, `tab`) and with
 * the other tabs' lists, so they sit under their own keys (`incidentsSearch`, `incidentsType`, `incidentsSeverity`,
 * `incidentsStatus`, `incidentsAssignee`, and the pager's `incidentsCursor`, `incidentsPage`, `incidentsRefresh`).
 */
const DEVICE_PARAM_PREFIX = 'incidents';

/**
 * One device's incidents, for the device page's Incidents tab, under the `incidents` prefix. A change to the search or
 * a funnel drops the cursor in the SAME URL write.
 */
export function DeviceIncidentsTable({ machineId, emptyState }: DeviceIncidentsTableProps) {
  const { params, setParam, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      type: { type: 'array', default: [] },
      severity: { type: 'array', default: [] },
      status: { type: 'array', default: [] },
      assignee: { type: 'array', default: [] },
    },
    { prefix: DEVICE_PARAM_PREFIX, resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );

  return (
    <IncidentsList
      selections={{
        type: params.type,
        // The device tab has no Customer filter; the stable empty list keeps the filter memo quiet.
        organizationId: NO_ITEMS,
        severity: params.severity,
        status: params.status,
        assigneeId: params.assignee,
      }}
      search={params.search}
      onSearchChange={value => setParam('search', value)}
      onSelectionsChange={selections =>
        setParams({
          type: selections.type,
          severity: selections.severity,
          status: selections.status,
          assignee: selections.assigneeId,
        })
      }
      machineId={machineId}
      statuses={ALL_INCIDENT_STATUSES}
      defaultStatuses={WORKING_SET_STATUSES}
      emptyState={emptyState}
      paramPrefix={DEVICE_PARAM_PREFIX}
    />
  );
}
