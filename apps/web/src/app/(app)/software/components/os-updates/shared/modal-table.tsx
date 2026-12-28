'use client';

import { type ColumnDef, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LiveTable } from '@/app/components/shared/live-table';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';

/** The width of an OS & Updates modal that lists rows (designs U1c, U1d, P1d); its height is its content's. */
export const LIST_MODAL_WIDTH = 'md:max-w-[880px]';

/** The column of a modal list's ↗, which opens the row's device in a new tab (design P1d). */
export const OPEN_DEVICE_COLUMN = { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' } as const;

/** Rows a modal's list draws while it is read: a modal list is short. */
export const MODAL_TABLE_SKELETON_ROWS = 3;

interface ModalTableProps<T> {
  /** Null while the list is read: the same columns over placeholder rows, in the caller's loading scope. */
  rows: readonly T[] | null;
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  /** Rows the frame holds before it scrolls. */
  pageSize?: number;
  rowHref?: (row: T) => string | null | undefined;
}

/** A short list inside an OS & Updates modal: the design system's table, no pager, scrolling past `pageSize` rows. */
export function ModalTable<T>({ rows, columns, getRowId, pageSize = 6, rowHref }: ModalTableProps<T>) {
  // No pager: TanStack's page reset on a new `data` would be a state change per new array (a render loop).
  const table = useDataTable<T>({
    data: (rows ?? NO_ITEMS) as T[],
    columns,
    getRowId,
    enableSorting: false,
    manualPagination: true,
  });
  // A modal's list has no pages to bound it, so it states a height and scrolls inside itself.
  const frame = { layout: 'grid', showRowCount: false, maxHeight: '40vh' } as const;
  if (!rows) return <LiveTable {...frame} columns={columns} pageSize={MODAL_TABLE_SKELETON_ROWS} />;
  return <LiveTable {...frame} table={table} pageSize={pageSize} rowHref={rowHref} />;
}
