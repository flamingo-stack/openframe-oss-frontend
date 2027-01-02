/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { ComputerMouseIcon, Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  type ColumnFiltersState,
  DataTable,
  type DataTableSettings,
  type DateFilterResult,
  type DateRange,
  FilterModal,
  SearchInput,
  type SortDirection,
  type SortingState,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type { TableDateFilter } from '@/app/components/shared/date-column-header';
import { LIVE_ROW_GAP_CLASS, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useNow } from '@/app/hooks/use-now';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { dateRangeToInstantBounds } from '@/lib/date-filter-params';
import { formatDateTime } from '@/lib/format-date';
import { useLiveRows } from '../../hooks/use-remote-session-watch-gate';
import { useDeleteRemoteSession, useSessionRecordings } from '../../hooks/use-session-recordings';
import type { Device } from '../../types/device.types';
import type { RecordingSummary } from '../../types/session-recording';
import { DeleteSessionDialog } from '../remote-sessions/delete-session-dialog';
import { REMOTE_SESSION_COLUMNS } from '../remote-sessions/remote-session-column-layout';
import { liveSessionRowClass, remoteSessionColumns } from '../remote-sessions/remote-session-columns';
import { EXPIRES_FILTER_OPTIONS, sessionHref } from '../remote-sessions/session-status';
import { TabEmptyState } from './tab-empty-state';

/**
 * The grid table's settings: the gear's menu of columns, with the viewer's layout (hidden columns, their order, resized
 * widths) kept in the browser under this table's own key.
 */
const REMOTE_SESSIONS_TABLE_SETTINGS: DataTableSettings = { storageKey: 'device-remote-sessions' };

interface RemoteSessionsTabProps {
  device: Device | null;
  /**
   * The table's layout. `grid` draws the lib's grid table (48px one-line rows, the session column pinned, Delete and
   * Open as action columns, the gear menu), at the tab's natural height: the page scrolls. Default `cards`.
   */
  tableLayout?: TableLayout;
}

const EMPTY_RECORDINGS: RecordingSummary[] = [];
const EMPTY_COLUMN_FILTERS: ColumnFiltersState = [];

/**
 * Rows the loading table holds (placeholder rows, drawn with their real cells): the list is read whole, so this is the
 * body's own default count (the lib's `DATA_TABLE_SKELETON_ROWS`), stated here so the rows and the body agree.
 */
const REMOTE_SESSIONS_SKELETON_ROWS = 10;

/** Newest session first, like every history list on the device page. */
const DEFAULT_SORTING: SortingState = [{ id: REMOTE_SESSION_COLUMNS.session.id, desc: true }];

/**
 * The empty table's line, by what narrowed it: the search, the session date
 * range, or a column funnel (EMPLOYEE / EXPIRES). Only a list with nothing
 * narrowing it says sessions will appear here.
 */
export function emptyDescription({
  search,
  hasDateRange,
  hasColumnFilters,
}: {
  search: string;
  hasDateRange: boolean;
  hasColumnFilters: boolean;
}): string {
  if (search) return `No results for "${search}".`;
  if (hasDateRange) return 'No sessions in the selected date range.';
  if (hasColumnFilters) return 'No sessions match the selected filters.';
  return 'Recorded remote sessions for this device will appear here.';
}

/** The column funnels the mobile FilterModal mirrors. */
const MODAL_FILTER_IDS = [REMOTE_SESSION_COLUMNS.employee.id, REMOTE_SESSION_COLUMNS.expires.id];

/** Remote sessions of this device, one row per session, each opening the recording it produced. */
export function RemoteSessionsTab({ device, tableLayout = 'cards' }: RemoteSessionsTabProps) {
  const router = useRouter();
  const deviceId = device?.machineId ?? null;
  // The device or the recordings gate has not answered (a loading scope): nothing is asked for until both have, so a
  // tenant without recordings never calls the recordings API.
  const scoped = useLoadingScope();
  const liveRows = useLiveRows();
  // With Watch live on the list is polled, so a session that starts or ends on the device shows without a reload.
  const { data, isLoading: isQueryLoading } = useSessionRecordings(scoped ? null : deviceId, {
    poll: liveRows !== null,
  });
  // The device has not answered (the page's loading scope), or this device's sessions have not.
  const isLoading = scoped || isQueryLoading;
  const deleteSession = useDeleteRemoteSession(deviceId ?? '');
  // The "Expires in N hours" countdown keeps moving while the tab is open.
  const now = useNow(60_000);

  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORTING);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(EMPTY_COLUMN_FILTERS);
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [deleteTarget, setDeleteTarget] = useState<RecordingSummary | null>(null);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const allRecordings = data ?? EMPTY_RECORDINGS;
  const recordings = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    // The picked calendar days become inclusive local-day instants, the same
    // bounds the server-side date filters send (`dateRangeToInstantBounds`).
    const bounds = dateRangeToInstantBounds(dateRange);
    const fromMs = bounds.from ? Date.parse(bounds.from) : null;
    const toMs = bounds.to ? Date.parse(bounds.to) : null;

    return allRecordings.filter(recording => {
      if (fromMs !== null || toMs !== null) {
        const startedMs = Date.parse(recording.startedAt);
        if (fromMs !== null && startedMs < fromMs) return false;
        if (toMs !== null && startedMs > toMs) return false;
      }
      if (!query) return true;
      return [recording.employee.name, recording.employee.role ?? '', formatDateTime(recording.startedAt)]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [allRecordings, dateRange, debouncedSearch]);

  // The SESSION header's calendar popover (Figma 744-40363, same control as the
  // Logs date column): session-date sort + range. The sort half writes into the
  // shared `sorting` state, so it and the DURATION header toggle stay mutually
  // exclusive like any two sorted columns.
  const sessionSortDirection: 'asc' | 'desc' =
    sorting[0]?.id === REMOTE_SESSION_COLUMNS.session.id && !sorting[0].desc ? 'asc' : 'desc';
  const handleDateFilterApply = useCallback((result: DateFilterResult) => {
    setDateRange(result.range);
    setSorting([{ id: REMOTE_SESSION_COLUMNS.session.id, desc: result.sort === 'desc' }]);
  }, []);
  const dateFilter: TableDateFilter = useMemo(
    () => ({ sortDirection: sessionSortDirection, range: dateRange, onApply: handleDateFilterApply }),
    [sessionSortDirection, dateRange, handleDateFilterApply],
  );

  // EMPLOYEE header funnel options - the technicians present in this device's
  // list (the rows carry no employee ids, so the name doubles as the value; the
  // filterFn compares it against the employee cell's accessor value).
  const employeeOptions = useMemo(() => {
    const names = [...new Set(allRecordings.map(recording => recording.employee.name))].sort();
    return names.map(name => ({ id: name, value: name, label: name }));
  }, [allRecordings]);

  // The mobile FilterModal (Figma 758-46869) and the desktop header funnels are
  // two views over the SAME columnFilters state, bridged between TanStack's
  // array shape and the modal's `Record<columnId, selectedIds>` shape.
  const modalFilterGroups = useMemo(
    () => [
      { id: REMOTE_SESSION_COLUMNS.employee.id, title: 'Employee', options: employeeOptions },
      { id: REMOTE_SESSION_COLUMNS.expires.id, title: 'Recording Expires', options: EXPIRES_FILTER_OPTIONS },
    ],
    [employeeOptions],
  );
  const modalFilters = useMemo(() => {
    const filters: Record<string, string[]> = {};
    for (const filter of columnFilters) {
      if (Array.isArray(filter.value) && filter.value.length > 0) filters[filter.id] = filter.value as string[];
    }
    return filters;
  }, [columnFilters]);
  const handleModalFilterChange = useCallback((filters: Record<string, string[]>) => {
    setColumnFilters(MODAL_FILTER_IDS.flatMap(id => (filters[id]?.length ? [{ id, value: filters[id] }] : [])));
  }, []);

  // Everything sortable on the desktop header is sortable in the modal too -
  // the same `sorting` state, so a direction picked here lights the header
  // arrow when the viewport grows (pattern from `invoices-history.tsx`).
  // Session is NOT in this list: its sort rides the date section below, the
  // same way the desktop header keeps it inside the calendar popover.
  const modalSortConfig = useMemo(
    () => ({
      columns: [{ key: REMOTE_SESSION_COLUMNS.duration.id, label: 'Duration' }],
      sortBy: sorting[0]?.id,
      sortDirection: sorting[0] ? ((sorting[0].desc ? 'desc' : 'asc') as SortDirection) : undefined,
    }),
    [sorting],
  );
  const handleModalSort = useCallback((columnId: string, direction: SortDirection) => {
    setSorting([{ id: columnId, desc: direction === 'desc' }]);
  }, []);
  const handleModalSortClear = useCallback(() => setSorting([]), []);

  // RBAC: deleting a session needs Manage on Remote sessions.
  const deleteRequires = usePermissionRequirement('REMOTE_SESSIONS_MANAGE');
  const columns = useMemo<ColumnDef<RecordingSummary>[]>(
    () =>
      remoteSessionColumns({
        dateFilter,
        employeeOptions,
        now,
        liveRows,
        onOpen: row => {
          const href = sessionHref(row, liveRows);
          if (href) router.push(href);
        },
        onDelete: setDeleteTarget,
        deleteRequires,
        layout: tableLayout,
      }),
    [dateFilter, employeeOptions, now, liveRows, router, tableLayout, deleteRequires],
  );
  const rowHref = (row: RecordingSummary) => sessionHref(row, liveRows);
  const rowClassName = (row: RecordingSummary) => cn(LIVE_ROW_GAP_CLASS, liveSessionRowClass(row, liveRows));

  // While the sessions are read the table holds placeholder rows, drawn with their real cells (`loadingCells`): each
  // cell draws its own loading form.
  const tableData = useMemo(
    () => (isLoading ? loadingPlaceholderRows<RecordingSummary>(REMOTE_SESSIONS_SKELETON_ROWS) : recordings),
    [isLoading, recordings],
  );
  const table = useDataTable<RecordingSummary>({
    data: tableData,
    columns,
    getRowId: (row: RecordingSummary) => row.id,
    clientSideSorting: true,
    clientSideFiltering: true,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
  });

  // The header only draws the indicator - the consumer owns the toggle cycle
  // (same pattern as the Vulnerabilities tab). TanStack's row model applies the
  // actual client-side sort from the `sorting` state.
  const sortState = sorting[0] ? { id: sorting[0].id, desc: sorting[0].desc } : null;
  const handleSortChange = useCallback((columnId: string) => {
    setSorting(prev => {
      const current = prev[0];
      if (!current || current.id !== columnId) return [{ id: columnId, desc: false }];
      if (!current.desc) return [{ id: columnId, desc: true }];
      return [];
    });
  }, []);

  if (!isLoading && !deviceId) {
    return (
      <TabEmptyState
        icon={<ComputerMouseIcon />}
        title="No remote sessions"
        description="Recorded remote sessions for this device will appear here."
      />
    );
  }

  if (!isLoading && allRecordings.length === 0) {
    return (
      <TabEmptyState
        icon={<ComputerMouseIcon />}
        title="No remote sessions"
        description="Recorded remote sessions for this device will appear here."
      />
    );
  }

  // A narrowed-empty result keeps its controls reachable: the search box (to
  // clear the query) and the header (its calendar is the only way to clear an
  // applied date range). Only a genuinely empty list drops them.
  const hasSearch = debouncedSearch.trim().length > 0;
  const isNarrowed = hasSearch || dateRange !== undefined;
  const isEmpty = recordings.length === 0;
  // The header's calendar is the only way to clear an applied date range, so the header stays with one.
  const showHeader = isLoading || !isEmpty || dateRange !== undefined;

  return (
    <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
      {(!isEmpty || isNarrowed || isLoading) && (
        <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] flex items-center gap-[var(--spacing-system-m)] py-[var(--spacing-system-l)]">
          {/* showDropdown={false}: the input filters the table below - the
              component's own suggestions dropdown ("No results found") makes
              no sense here. */}
          <div className="flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search for Remote Session"
              showDropdown={false}
            />
          </div>
          {/* On mobile the column funnels are gone with the header cells - the
              standard filters button beside the search opens them as a modal
              (Figma 758-46869, same pattern as the schedule-runs toolbar). */}
          <Button
            variant="outline"
            size="icon"
            className="content-md:hidden"
            onClick={() => setMobileFilterOpen(true)}
            aria-label="Open filters"
            leftIcon={<Filter02Icon className="text-ods-text-primary" />}
          />
        </DataTable.Frame.Toolbar>
      )}

      {/* The settings belong to the grid; the table keeps its natural height in both layouts (the page scrolls). */}
      <DataTable
        table={table}
        layout={tableLayout}
        settings={tableLayout === 'grid' ? REMOTE_SESSIONS_TABLE_SETTINGS : undefined}
      >
        {/* The grid's results count sits above the table, shown where the header is; the card header carries its own
            (`rightSlot`), which the grid header does not draw. */}
        {showHeader && tableLayout === 'grid' && (
          <DataTable.Meta>
            <DataTable.RowCount itemName="result" loading={isLoading} />
          </DataTable.Meta>
        )}
        {showHeader && (
          <DataTable.Header
            sort={sortState}
            onSortChange={handleSortChange}
            // The results count at the right edge of the header row, per the
            // mockup - counts the table's row model, so search and the
            // employee funnel both narrow it.
            rightSlot={<DataTable.RowCount itemName="result" loading={isLoading} />}
            loading={isLoading}
          />
        )}
        <DataTable.Body
          loading={isLoading}
          loadingCells={isLoading}
          skeletonRows={REMOTE_SESSIONS_SKELETON_ROWS}
          rowClassName={rowClassName}
          rowHref={rowHref}
          emptyState={{
            icon: <ComputerMouseIcon />,
            title: 'No remote sessions found',
            description: emptyDescription({
              search: debouncedSearch,
              hasDateRange: dateRange !== undefined,
              hasColumnFilters: columnFilters.length > 0,
            }),
          }}
        />
      </DataTable>

      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filterGroups={modalFilterGroups}
        currentFilters={modalFilters}
        onFilterChange={handleModalFilterChange}
        sortConfig={modalSortConfig}
        onSort={handleModalSort}
        onSortClear={handleModalSortClear}
        // The SESSION calendar is a desktop header control - on mobile the same
        // session-date sort + range live here, drafted with the other filters.
        // Section order (sort -> groups -> date) is FilterModal's own, shared
        // with every other consumer.
        dateFilter={{
          title: 'Session',
          sort: sessionSortDirection,
          range: dateRange,
          onChange: handleDateFilterApply,
        }}
      />

      <DeleteSessionDialog
        open={deleteTarget !== null}
        onOpenChange={open => {
          if (!open) setDeleteTarget(null);
        }}
        startedAt={deleteTarget?.startedAt ?? null}
        isPending={deleteSession.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          // A refusal is toasted and the row stays as it was.
          deleteSession.mutate(
            { sessionId: deleteTarget.id, recordingId: deleteTarget.recordingId },
            { onSettled: () => setDeleteTarget(null) },
          );
        }}
      />
    </DataTable.Frame>
  );
}
