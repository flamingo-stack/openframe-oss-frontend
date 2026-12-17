'use client';

import {
  type ColumnDef,
  DataTable,
  type Row,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { auditEventChanges_event$key } from '@/__generated__/auditEventChanges_event.graphql';
import { LiveTable } from '@/app/components/shared/live-table';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { type AuditChangeRow, auditChangeRows, auditNoChangesNote } from '../../audit/lib/audit-changes';
import { AUDIT_EVENT_CARD_CLASS, AuditEventBlock } from './audit-event-block';

const changesFragment = graphql`
  fragment auditEventChanges_event on AuditEventDetails {
    action
    outcome
    changes
  }
`;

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

const getRowId = (row: ChangeRow) => row.field ?? '';

/** The loaded table: one row per changed field. */
function AuditChangesTable({ rows }: { rows: AuditChangeRow[] }) {
  const tableGrid = useTableGrid(AUDIT_CHANGES_TABLE_KEY);
  const table = useDataTable<ChangeRow>({ data: rows, columns: COLUMNS, getRowId, enableSorting: false });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      skeletonRows={AUDIT_CHANGES_SKELETON_ROWS}
      showRowCount={false}
      itemName="change"
    />
  );
}

/** The table in its loading form: the same columns over placeholder rows. */
function AuditChangesTableLoading() {
  const tableGrid = useTableGrid(AUDIT_CHANGES_TABLE_KEY);
  return (
    <LiveTable
      {...tableGrid}
      columns={COLUMNS}
      skeletonRows={AUDIT_CHANGES_SKELETON_ROWS}
      showRowCount={false}
      itemName="change"
    />
  );
}

function AuditChangesContent({ eventRef }: { eventRef: auditEventChanges_event$key | null }) {
  const event = useFragment(changesFragment, eventRef);
  const loading = useLoadingScope() || !event;
  if (loading) {
    return (
      <AuditEventBlock title="Changes">
        <AuditChangesTableLoading />
      </AuditEventBlock>
    );
  }
  const rows = auditChangeRows(event.changes);
  if (rows.length === 0) {
    const note = auditNoChangesNote({ action: event.action, outcome: event.outcome });
    return (
      <AuditEventBlock title="Changes">
        <div className={`${AUDIT_EVENT_CARD_CLASS} flex flex-col gap-[var(--spacing-system-xxs)]`}>
          <p className="text-ods-text-primary text-h4">{note.title}</p>
          <p className="text-ods-text-secondary text-h6">{note.description}</p>
        </div>
      </AuditEventBlock>
    );
  }
  return (
    <AuditEventBlock title="Changes">
      <AuditChangesTable rows={rows} />
    </AuditEventBlock>
  );
}

/**
 * Changes: field, before, after for each changed field; otherwise why there are none. The app's table (cards, or the
 * grid under the `data-table-grid` flag); a section of the event's page, so the page scrolls and the header pins.
 */
export function AuditChangesBlock({ eventRef }: { eventRef: auditEventChanges_event$key | null }) {
  return (
    <TableLayoutScope>
      <AuditChangesContent eventRef={eventRef} />
    </TableLayoutScope>
  );
}
