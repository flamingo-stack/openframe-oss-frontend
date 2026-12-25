import {
  actionColumn,
  type ColumnDef,
  DataTable,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import type { KeyAccessView } from '../utils/api-key-access';
import { KeyAccessCell, KeyAccessGridCell, KeyGridDate } from './api-key-cells';
import { ApiKeyStatusTag } from './api-key-status-tag';
import { CellText } from './cell-text';
import { GridCellText } from './grid-cell-text';

/**
 * A row: the key and, while roles are drawn, its role and customers in words. They are in the row, not looked up by the
 * cell: the table draws a row again only for new data, and a name may be read after the key.
 */
export type KeyRow = ApiKeyRecord & { access?: KeyAccessView };

/** The key's role and customers, after its status, while roles are drawn. */
const ACCESS_COLUMNS: ColumnDef<KeyRow>[] = [
  {
    id: 'role',
    header: 'Role',
    cell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessCell access={row.original.access} column="role" />,
    size: 200,
    meta: {
      width: 'w-[140px] shrink-0',
      hideAt: 'md',
      label: 'Role',
      gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessGridCell access={row.original.access} column="role" />,
    },
  },
  {
    id: 'customers',
    header: 'Customers',
    cell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessCell access={row.original.access} column="customers" />,
    size: 220,
    meta: {
      width: 'w-[160px] shrink-0',
      hideAt: 'lg',
      label: 'Customers',
      gridCell: ({ row }: { row: Row<KeyRow> }) => (
        <KeyAccessGridCell access={row.original.access} column="customers" />
      ),
    },
  },
];

/**
 * The list's columns, loaded and loading alike. Card rows: mobile keeps only name/description, status and the actions
 * menu; the rest fold in at tablet (expires), desktop (usage, created) and wide desktop (key id). With roles drawn the
 * role joins at tablet and the customers at desktop, and usage, created and key id move a step wider. Beside the card
 * layout's `meta.width` each data column states what the grid layout reads: a `size`, a one-line `gridCell` where the
 * card cell has two lines, a `label`. `renderMenu`: a row's "…".
 */
export function apiKeyColumns(
  rolesDrawn: boolean,
  renderMenu: (apiKey: ApiKeyRecord) => ReactNode,
): ColumnDef<KeyRow>[] {
  return [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({ row }: { row: Row<KeyRow> }) => (
        <div className="flex min-w-0 flex-col">
          <TruncateText>{row.original.name}</TruncateText>
          <CellText variant="h6" tone="secondary" text={row.original.description || EMPTY_VALUE} />
        </div>
      ),
      size: 320,
      meta: {
        width: 'flex-1 min-w-0',
        label: 'Name',
        gridCell: ({ row }: { row: Row<KeyRow> }) => (
          <GridCellText text={row.original.name} secondary={row.original.description || undefined} />
        ),
      },
    },
    {
      accessorKey: 'enabled',
      header: 'Status',
      cell: ({ row }: { row: Row<KeyRow> }) => <ApiKeyStatusTag apiKey={row.original} />,
      // Fits the longest tag, ACCESS REDUCED (137px), and in the grid the cell's padding.
      size: 170,
      meta: {
        width: 'w-auto shrink-0 content-md:w-[140px]',
        label: 'Status',
        gridCell: ({ row }: { row: Row<KeyRow> }) => <DataTable.Cell tag={<ApiKeyStatusTag apiKey={row.original} />} />,
      },
    },
    ...(rolesDrawn ? ACCESS_COLUMNS : []),
    {
      accessorKey: 'id',
      header: 'Key ID',
      cell: ({ row }: { row: Row<KeyRow> }) => <CellText mono text={row.original.id} />,
      // One line of monospace already: the grid draws the same cell.
      size: 300,
      meta: { width: 'w-[240px] shrink-0', hideAt: rolesDrawn ? '2xl' : 'xl', label: 'Key ID' },
    },
    {
      accessorKey: 'totalRequests',
      header: 'Usage',
      cell: ({ row }: { row: Row<KeyRow> }) => <CellText text={formatCount(row.original.totalRequests)} />,
      size: 120,
      meta: { width: 'w-[100px] shrink-0', hideAt: rolesDrawn ? 'xl' : 'lg', label: 'Usage' },
    },
    {
      accessorKey: 'createdAt',
      header: 'Created',
      cell: ({ row }: { row: Row<KeyRow> }) => (
        <div className="flex min-w-0 flex-col">
          <CellText text={formatDate(row.original.createdAt)} />
          <CellText variant="h6" tone="secondary" text={formatTime(row.original.createdAt)} />
        </div>
      ),
      size: 200,
      meta: {
        width: 'w-[140px] shrink-0',
        hideAt: rolesDrawn ? 'xl' : 'lg',
        label: 'Created',
        gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyGridDate value={row.original.createdAt} />,
      },
    },
    {
      accessorKey: 'expiresAt',
      header: 'Expires',
      cell: ({ row }: { row: Row<KeyRow> }) => (
        <div className="flex min-w-0 flex-col">
          <CellText text={formatDate(row.original.expiresAt)} />
          <CellText variant="h6" tone="secondary" text={formatTime(row.original.expiresAt)} />
        </div>
      ),
      size: 200,
      meta: {
        width: 'w-[140px] shrink-0',
        hideAt: 'md',
        label: 'Expires',
        gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyGridDate value={row.original.expiresAt} />,
      },
    },
    // The row menu: the grid's action column. `actionColumn()` gives the card layout the `meta` this column always had
    // (`w-12 shrink-0 flex-none`, right-aligned, shown at every width), so the card rows do not change.
    actionColumn<KeyRow>({
      id: 'actions',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          {renderMenu(row.original)}
        </div>
      ),
    }),
  ];
}
