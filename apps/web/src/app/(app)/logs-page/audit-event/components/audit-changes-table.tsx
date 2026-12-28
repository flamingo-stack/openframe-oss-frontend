'use client';

import {
  type ColumnDef,
  DataTable,
  type Row,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import type { AuditChangeRow } from '../../audit/lib/audit-changes';

/** The changed fields a Changes table typically holds, while it is read. */
const AUDIT_CHANGES_SKELETON_ROWS = 2;

/** The table's saved column layout in the grid (hidden columns, order, widths). */
const AUDIT_CHANGES_TABLE_KEY = 'audit-event-changes';

const CHANGES_COLUMNS = {
  field: { id: 'field', header: 'Field', width: 'w-1/4 shrink-0' },
  before: { id: 'before', header: 'Before', width: 'flex-1 min-w-0' },
  after: { id: 'after', header: 'After', width: 'flex-1 min-w-0' },
} satisfies Record<string, TableSkeletonColumn>;

/** A row as its cells read it: a loading row (`loadingPlaceholderRows`) has none of the fields. */
type ChangeRow = Partial<AuditChangeRow>;

/** One cell's text: a card row's is cut to one line with its whole value in a tooltip, as the grid's cell is. */
function changeColumn(
  column: TableSkeletonColumn,
  value: (row: ChangeRow) => string,
  options: { size: number; mono?: boolean; tone?: 'secondary'; enableHiding?: boolean },
): ColumnDef<ChangeRow> {
  return {
    id: column.id,
    header: column.header,
    size: options.size,
    enableHiding: options.enableHiding,
    cell: ({ row }: { row: Row<ChangeRow> }) => (
      <TruncateText mono={options.mono} tone={options.tone}>
        {value(row.original)}
      </TruncateText>
    ),
    meta: liveColumnMeta(column, {
      label: column.header,
      gridCell: ({ row }: { row: Row<ChangeRow> }) => <DataTable.Cell text={value(row.original)} />,
    }),
  };
}

/** Field, before, after for each changed field, in the stored order. The field names the row: it is never hidden. */
const COLUMNS: ColumnDef<ChangeRow>[] = [
  changeColumn(CHANGES_COLUMNS.field, row => row.field ?? '', { size: 240, mono: true, enableHiding: false }),
  changeColumn(CHANGES_COLUMNS.before, row => row.before ?? '', { size: 320, tone: 'secondary' }),
  changeColumn(CHANGES_COLUMNS.after, row => row.after ?? '', { size: 320 }),
];

/** What the table holds while it is read: rows with none of the fields, drawn with their real cells as bars. */
const LOADING_ROWS = loadingPlaceholderRows<ChangeRow>(AUDIT_CHANGES_SKELETON_ROWS);

const getRowId = (row: ChangeRow, index: number) => row.field ?? `loading-${index}`;

/** One row per changed field. `rows`: null while the event is read. */
export function AuditChangesTable({ rows }: { rows: AuditChangeRow[] | null }) {
  const loading = useLoadingScope() || !rows;
  const tableGrid = useTableGrid(AUDIT_CHANGES_TABLE_KEY);
  const table = useDataTable<ChangeRow>({
    data: loading ? LOADING_ROWS : rows,
    columns: COLUMNS,
    getRowId,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      loadingCells={loading}
      skeletonRows={AUDIT_CHANGES_SKELETON_ROWS}
      showRowCount={false}
      itemName="change"
    />
  );
}
