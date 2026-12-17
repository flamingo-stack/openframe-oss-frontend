'use client';

import { type ColumnDef, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LiveTable } from '@/app/components/shared/live-table';

interface ModalTableProps<T> {
  rows: readonly T[];
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  /** Rows the frame holds before it scrolls. */
  pageSize?: number;
  rowHref?: (row: T) => string | null | undefined;
}

/** A short list inside an OS & Updates modal: the design system's table, no pager, scrolling past `pageSize` rows. */
export function ModalTable<T>({ rows, columns, getRowId, pageSize = 6, rowHref }: ModalTableProps<T>) {
  const table = useDataTable<T>({ data: rows as T[], columns, getRowId, enableSorting: false });
  return (
    <LiveTable
      table={table}
      pageSize={pageSize}
      layout="grid"
      showRowCount={false}
      stickyHeader={false}
      maxHeight="40vh"
      rowHref={rowHref}
    />
  );
}
