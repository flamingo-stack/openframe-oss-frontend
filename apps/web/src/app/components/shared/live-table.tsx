/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  type ColumnDef,
  DataTable,
  type DataTableBodyProps,
  type DataTableInfiniteFooterProps,
  type DataTableInstance,
  type DataTableLayout,
  type DataTableSettings,
  type DataTableSortState,
  useDataTable,
  AutoRefreshControl,
  type AutoRefreshControlProps,
  TABLE_PAGINATION_PENDING,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useMemo } from 'react';
import { pluralNoun } from '@/lib/pluralize';

/**
 * The gap under every row of a list table, its skeleton rows included. Every table that gaps its rows uses this one
 * class (a `DataTable.Body` outside `LiveTable` passes it as its `rowClassName`).
 */
export const LIVE_ROW_GAP_CLASS = 'mb-1';

/**
 * A refetch is in flight and the rows inside are the previous result: they are dimmed, never unmounted (swapping them
 * for skeletons is the flash the deferred query avoids). The one place a list draws that dim; `LiveTable` wraps its
 * table in it, and a list table that is not a `LiveTable` wraps itself.
 */
export function PendingDim({ isPending, children }: { isPending: boolean; children: ReactNode }) {
  return <div className={cn('transition-opacity duration-200', isPending && 'opacity-60')}>{children}</div>;
}

/**
 * One page of rows still being read: an id each and nothing a cell can show. A table holds them while it loads and its
 * body draws them with their REAL cells (`DataTable.Body`'s `loadingCells`): every part of a cell switches itself in
 * the body's loading scope, so a loading row is the loaded row's own layout. A cell must therefore read its row's
 * fields as possibly absent and draw them through parts that switch (`TruncateText`, `Tag`, a cell's own switch).
 */
export function loadingPlaceholderRows<T>(count: number): T[] {
  return Array.from({ length: count }, (_, index) => ({ id: `loading-${index}` }) as T);
}

/**
 * How many skeleton rows the body draws while it loads: a paged list's `pageSize` (one full page; the next page's
 * footer draws the same), or a list read whole's `skeletonRows` (its typical row count; such a list has no footer).
 */
export type LiveTableRows =
  | {
      /** The list's own page size: the body (and the next page's footer) draw that many skeleton rows. */
      pageSize: number;
      skeletonRows?: never;
    }
  | {
      /** The typical row count of a list read whole (no paging): the body's skeleton rows. */
      skeletonRows: number;
      pageSize?: never;
    };

interface LiveTableShellProps<T> {
  /**
   * The table's layout. `grid`: one bordered table of 48px one-line rows, at every width (a grid table has no card
   * form). Default `cards`. What a list's columns need before it switches (a `size`, a one-line `meta.gridCell`,
   * action columns, a `meta.label`): the core library's `docs/DATA_TABLE_GRID.md`.
   */
  layout?: DataTableLayout;
  /**
   * Grid layout, a short list in a modal only: the most height it takes (`'40vh'`) before it scrolls inside itself. A
   * table on a page never states one: it is as tall as its page of rows, and the page scrolls.
   */
  maxHeight?: string;
  /**
   * Grid layout: puts the settings gear in the header (hide, show and reorder columns). With a `storageKey` the
   * viewer's layout is kept in the browser: one key per table.
   */
  settings?: DataTableSettings;
  /**
   * `false` lets the column header scroll with the rows (a table in a box that scrolls on its own). Leave it out: the
   * header pins by default (`DataTablePinning` in the app shell), under the toolbar of a `DataTable.Frame` around it.
   */
  stickyHeader?: boolean;
  /** `false` hides the column header (a list embedded under its own heading). Default `true`. */
  showHeader?: boolean;
  /** `false` leaves the row count out of the header (a list whose count says nothing). Default `true`. */
  showRowCount?: boolean;
  /** What a row is called in the header's count ("result", "article"). The count's own default otherwise. */
  itemName?: string;
  /** `itemName`'s plural when it does not take a plain -s ("policies"). */
  itemNamePlural?: string;
  /** The server's total, when the list knows it (the row count otherwise counts the loaded rows). */
  totalCount?: number;
  /** Server-side sort shown on the header. */
  sort?: DataTableSortState | null;
  onSortChange?: (columnId: string) => void;
  /**
   * A refetch is in flight and the rows on screen are the previous result: they are dimmed (`PendingDim`), never
   * unmounted.
   */
  isPending?: boolean;
  /** What the body says when the answer has no rows. */
  emptyState?: DataTableBodyProps<T>['emptyState'];
  /** Where a row links to. */
  rowHref?: (row: T) => string | null | undefined;
  /** Click on a row (a list that opens a drawer rather than a page). Wins over `rowHref`. */
  onRowClick?: (row: T) => void;
  /**
   * A row's own classes beside the row gap (an open row's ground). The gap itself is the table's
   * (`LIVE_ROW_GAP_CLASS`, on its skeleton rows too); the body skips a function on skeleton rows.
   */
  rowClassName?: (row: T) => string;
  /** Content attached below a row, inside the same card (the body's `renderSubRow`). */
  renderSubRow?: DataTableBodyProps<T>['renderSubRow'];
  /** The design row height, when the list's rows are not the default (the body's `rowHeightClassName`). */
  rowHeightClassName?: string;
  /** The next page's infinite-scroll sentinel; `null` (or omitted) draws none. */
  footer?: Omit<DataTableInfiniteFooterProps, 'skeletonRows'> | null;
  /**
   * The pager of a paged list (`useCursorPager`'s `footerProps`): First · Previous · Next in the row above the table,
   * with the page's range ("21–40 of 340 results") in place of the count. `null`: a paged list whose first page is
   * being read (its loading form): the pager is drawn, waiting. Wins over `footer`: a paged list has no infinite
   * scroll.
   */
  pager?: CursorPagerFooterProps | null;
  /**
   * The auto-refresh picker in the header (`useAutoRefresh`'s `control`). Opt-in: only a list that refetches its page
   * silently passes it (a paged or load-all list), never one still on infinite scroll.
   */
  refresh?: AutoRefreshControlProps | null;
  /**
   * The table holds placeholder rows while it loads (`loadingPlaceholderRows`, one page): the body draws them with
   * their real cells in its loading scope. Set by the `columns` form itself; a list that builds its own table over
   * placeholder rows while loading sets it too.
   */
  loadingCells?: boolean;
}

export type LiveTableProps<T> = LiveTableShellProps<T> &
  LiveTableRows &
  (
    | {
        /** The loaded table, built by the list's Relay container. */
        table: DataTableInstance<T>;
        columns?: never;
      }
    | {
        /**
         * Before the first page answers: the live table's own columns, from the same builder the loaded table calls
         * (funnels pending, no row actions). The table is built here over one page of placeholder rows
         * (`loadingPlaceholderRows`) and drawn in the caller's loading scope, where every cell and the row count draw
         * their own loading form.
         */
        columns: ColumnDef<T>[];
        table?: never;
      }
  );

/**
 * THE live-list table shell: the pending dim, the row above the table (the count, or a paged list's range with its
 * pager, and the auto-refresh picker), the sticky column header, the body and the infinite-scroll footer. The loaded list hands it its table; its loading form hands it the same columns with no
 * table, so the loading table and the loaded one are the same markup and cannot lay out differently.
 *
 * A list moves to the grid layout by passing `layout="grid"` (with `settings` as it needs them), in
 * both forms. On a page the table is as tall as its rows (one page of them): the page scrolls, and the header pins
 * under the toolbar of the `DataTable.Frame` around it. Everything the shell draws works there as it does on cards; the row gap and `rowHeightClassName` are
 * card-row options the grid does not read.
 */
export function LiveTable<T>(props: LiveTableProps<T>) {
  if (props.table) return <LiveTableShell {...props} table={props.table} />;
  return <LoadingRowsLiveTable {...props} columns={props.columns} />;
}

function LoadingRowsLiveTable<T>({
  columns,
  ...shell
}: LiveTableShellProps<T> & LiveTableRows & { columns: ColumnDef<T>[] }) {
  const count = shell.pageSize ?? shell.skeletonRows;
  const data = useMemo(() => loadingPlaceholderRows<T>(count), [count]);
  const table = useDataTable<T>({ data, columns, enableSorting: false });
  return <LiveTableShell {...shell} table={table} loadingCells />;
}

function LiveTableShell<T>({
  table,
  pageSize,
  skeletonRows,
  stickyHeader,
  showHeader = true,
  showRowCount = true,
  itemName,
  itemNamePlural,
  totalCount,
  sort,
  onSortChange,
  isPending = false,
  emptyState,
  rowHref,
  onRowClick,
  rowClassName,
  renderSubRow,
  rowHeightClassName,
  footer,
  pager,
  refresh,
  loadingCells = false,
  layout = 'cards',
  maxHeight,
  settings,
}: LiveTableShellProps<T> & LiveTableRows & { table: DataTableInstance<T> }) {
  const rows = pageSize ?? skeletonRows;
  const grid = layout === 'grid';
  // An empty FIRST page draws no pager (the empty state is the whole answer); an empty later page keeps it.
  const nounFor = itemNamePlural ? (count: number, noun: string) => pluralNoun(count, noun, itemNamePlural) : undefined;
  const paged =
    pager !== undefined &&
    (pager === null || loadingCells || table.getRowModel().rows.length > 0 || !pager.isFirstPage);
  const rowCount = showRowCount && (
    <DataTable.RowCount itemName={itemName} pluralize={nounFor} totalCount={totalCount} loading={loadingCells} />
  );
  // The card header's right slot is drawn OVER the column titles: it fits the short count, not a control. A table
  // with auto-refresh or a pager moves its count (a paged list: its range) into the row above the table, as a grid
  // table keeps it. A paged list keeps the row even without its header, so the way back stays.
  const metaRow = paged || (showHeader && (grid || refresh) && (rowCount || refresh));
  return (
    <PendingDim isPending={isPending}>
      {/* The height and the settings belong to the grid: a list left on cards passes neither. */}
      <DataTable
        table={table}
        layout={layout}
        maxHeight={grid ? maxHeight : undefined}
        settings={grid ? settings : undefined}
      >
        {/* The row above the table (a direct child: the table keeps it above its rows, so the pager never
            scrolls with the rows): the results count, or a paged list's range, then the pager and the auto-refresh
            picker. The card header carries the count in `rightSlot` when there is no such row. */}
        {metaRow && (
          <DataTable.Meta
            pagination={
              paged && (
                <DataTable.Pagination
                  pager={pager ?? TABLE_PAGINATION_PENDING}
                  // While the next page (or a filter's) is read the rows on screen are the last ones: the buttons wait
                  // (the range stays), so a second Next cannot resend the same cursor under the next page's index.
                  loading={pager === null || loadingCells || isPending}
                />
              )
            }
            actions={refresh && <AutoRefreshControl {...refresh} />}
          >
            {paged
              ? showRowCount && (
                  <DataTable.PageRange
                    itemName={itemName}
                    pluralize={nounFor}
                    rangeStart={pager?.rangeStart}
                    totalCount={totalCount}
                    hasNextPage={pager?.hasNextPage}
                    loading={pager === null || loadingCells}
                  />
                )
              : rowCount}
          </DataTable.Meta>
        )}
        {showHeader && (
          <DataTable.Header
            stickyHeader={stickyHeader}
            rightSlot={metaRow ? undefined : rowCount}
            sort={sort}
            onSortChange={onSortChange}
            // What the body gets: a loading grid table names no column (the card header does not read it).
            loading={loadingCells}
          />
        )}
        <DataTable.Body
          loadingCells={loadingCells}
          skeletonRows={rows}
          emptyState={emptyState}
          rowClassName={rowClassName ? (row: T) => cn(LIVE_ROW_GAP_CLASS, rowClassName(row)) : LIVE_ROW_GAP_CLASS}
          rowHref={rowHref}
          onRowClick={onRowClick}
          renderSubRow={renderSubRow}
          rowHeightClassName={rowHeightClassName}
        />
        {!paged && footer && <DataTable.InfiniteFooter {...footer} skeletonRows={rows} />}
      </DataTable>
    </PendingDim>
  );
}
