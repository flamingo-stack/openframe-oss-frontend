'use client';

import { TerminalMonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
  type ColumnDef,
  type Row,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  osUpdatesTable_osUpdate$data,
  osUpdatesTable_osUpdate$key,
} from '@/__generated__/osUpdatesTable_osUpdate.graphql';
import { EmptyState, oneLineEmptyState, liveColumnMeta } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { multiColumnFilter } from '../../shared/column-filters';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { OsUpdateAgeCell } from './os-update-age-cell';
import { OsUpdateInstalledCell } from './os-update-installed-cell';
import { OsUpdateKbCell } from './os-update-kb-cell';
import { OsUpdateNameCell } from './os-update-name-cell';
import { OsUpdateSeverityCell } from './os-update-severity-cell';
import { OsUpdateStabilityCell } from './os-update-stability-cell';
import { OsUpdateTypeCell } from './os-update-type-cell';
import { OS_UPDATES_PAGE_SIZE, OS_UPDATES_SETTINGS_KEY, OS_UPDATES_COLUMNS } from './os-updates-columns';
import type { OsUpdatesFilterOptions } from './os-updates-filter-options';

const osUpdatesTableFragment = graphql`
  fragment osUpdatesTable_osUpdate on OsUpdate @relay(plural: true) {
    id
    ...osUpdateNameCell_osUpdate
    ...osUpdateKbCell_osUpdate
    ...osUpdateTypeCell_osUpdate
    ...osUpdateSeverityCell_osUpdate
    ...osUpdateAgeCell_osUpdate
    ...osUpdateInstalledCell_osUpdate
    ...osUpdateStabilityCell_osUpdate
  }
`;

type OsUpdateRow = osUpdatesTable_osUpdate$data[number];

/** The columns, each cell reading its own fragment; the funnels offer what the tenant's updates have. */
export function buildOsUpdatesColumns(options: OsUpdatesFilterOptions, now: number): ColumnDef<OsUpdateRow>[] {
  return [
    {
      id: OS_UPDATES_COLUMNS.name.id,
      header: OS_UPDATES_COLUMNS.name.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateNameCell osUpdate={row.original} />,
      enableSorting: false,
      size: 360,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.name, { gridSecondLine: true }),
    },
    {
      id: OS_UPDATES_COLUMNS.kb.id,
      header: OS_UPDATES_COLUMNS.kb.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateKbCell osUpdate={row.original} />,
      enableSorting: false,
      size: 120,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.kb),
    },
    {
      id: OS_UPDATES_COLUMNS.classification.id,
      header: OS_UPDATES_COLUMNS.classification.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateTypeCell osUpdate={row.original} />,
      enableSorting: false,
      size: 120,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.classification, { filter: { options: options.classifications } }),
    },
    {
      id: OS_UPDATES_COLUMNS.severity.id,
      header: OS_UPDATES_COLUMNS.severity.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateSeverityCell osUpdate={row.original} />,
      enableSorting: false,
      size: 140,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.severity, { filter: { options: options.severities } }),
    },
    {
      id: OS_UPDATES_COLUMNS.age.id,
      header: OS_UPDATES_COLUMNS.age.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateAgeCell osUpdate={row.original} now={now} />,
      enableSorting: false,
      size: 110,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.age),
    },
    {
      id: OS_UPDATES_COLUMNS.installed.id,
      header: OS_UPDATES_COLUMNS.installed.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateInstalledCell osUpdate={row.original} />,
      enableSorting: false,
      size: 180,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.installed),
    },
    {
      id: OS_UPDATES_COLUMNS.stability.id,
      header: OS_UPDATES_COLUMNS.stability.header,
      cell: ({ row }: { row: Row<OsUpdateRow> }) => <OsUpdateStabilityCell osUpdate={row.original} />,
      enableSorting: false,
      size: 120,
      meta: liveColumnMeta(OS_UPDATES_COLUMNS.stability),
    },
    openRowColumn<OsUpdateRow>(OS_UPDATES_COLUMNS.open, row => ({
      label: 'Open in new tab',
      href: routes.software.osUpdate(row.id),
    })),
  ];
}

const getRowId = (row: OsUpdateRow) => row.id;
const rowHref = (row: OsUpdateRow) => routes.software.osUpdate(row.id);

/** What the table takes from the list frame: the live funnels and sort, the empty report, the header offset. */
export type OsUpdatesTableListProps = Pick<
  SoftwareListFrameRenderProps,
  | 'debouncedSearch'
  | 'sortState'
  | 'onSortChange'
  | 'selections'
  | 'onSelectionsChange'
  | 'isPending'
  | 'onEmptyChange'
  | 'stickyHeaderOffset'
>;

interface OsUpdatesTableProps {
  /** Null in a loading scope: the table draws its loading form, the same columns over placeholder rows. */
  rows: osUpdatesTable_osUpdate$key | null;
  totalCount: number;
  filterOptions: OsUpdatesFilterOptions;
  list: OsUpdatesTableListProps;
  /** The page is narrowed to some customers: no rows then is a filter with no match, not a tenant with no updates. */
  customersPicked: boolean;
  paged: { pager: CursorPagerFooterProps | null; refresh?: AutoRefreshControlProps };
}

/** One page of the tenant's OS updates, or in a loading scope its loading form. */
export function OsUpdatesTable({
  rows: rowRefs,
  totalCount,
  filterOptions,
  list,
  customersPicked,
  paged,
}: OsUpdatesTableProps) {
  const tableGrid = useTableGrid(OS_UPDATES_SETTINGS_KEY);
  const loading = useLoadingScope();
  const rows = useFragment(osUpdatesTableFragment, loading ? null : rowRefs) ?? null;
  // The age is a coarse "9 days": sampled once, so a render stays pure.
  const [now] = useState(() => Date.now());
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(list.selections, list.onSelectionsChange);
  const filtered = customersPicked || Object.values(list.selections).some(values => values.length > 0);

  const table = useDataTable<OsUpdateRow>({
    // Relay's own array (or one shared empty one): a new `data` rebuilds every row.
    data: (rows ?? NO_ITEMS) as OsUpdateRow[],
    columns: buildOsUpdatesColumns(filterOptions, now),
    getRowId,
    enableSorting: false,
    // The server pages: TanStack's page reset on a new `data` is a state change, and a fresh array is a render loop.
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  const showEmptyState =
    rows !== null &&
    !list.debouncedSearch &&
    !filtered &&
    !list.isPending &&
    rows.length === 0 &&
    paged.pager?.isFirstPage !== false;
  const { onEmptyChange } = list;
  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<TerminalMonitorIcon />}
        title="No Windows updates yet"
        description="Windows updates will be listed here once your devices report them."
      />
    );
  }

  if (!rows) {
    return (
      <LiveTable
        {...tableGrid}
        columns={buildOsUpdatesColumns(filterOptions, now)}
        pageSize={OS_UPDATES_PAGE_SIZE}
        stickyHeaderOffset={list.stickyHeaderOffset}
        itemName="result"
        {...paged}
      />
    );
  }

  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={OS_UPDATES_PAGE_SIZE}
      stickyHeaderOffset={list.stickyHeaderOffset}
      itemName="result"
      totalCount={totalCount}
      sort={list.sortState}
      onSortChange={list.onSortChange}
      isPending={list.isPending}
      emptyState={oneLineEmptyState(
        list.debouncedSearch
          ? `No updates found matching "${list.debouncedSearch}". Try adjusting your search.`
          : 'No updates match these filters.',
      )}
      rowHref={rowHref}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}
