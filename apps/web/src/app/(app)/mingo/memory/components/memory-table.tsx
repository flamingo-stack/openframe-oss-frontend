'use client';

import {
  type AutoRefreshControlProps,
  type ColumnDef,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useRowDialog } from '@/app/components/shared/use-row-dialog';
import type { MingoMemoryTab } from '@/lib/routes';
import type { MemoryEntry } from '../api/memory-api';
import { useMemoryCustomerNames } from '../hooks/use-memory-customer-names';
import { MEMORY_PAGE_SIZE } from '../hooks/use-memory-entries';
import { useMemoryMutations } from '../hooks/use-memory-mutations';
import { ForgetMemoryModal } from './forget-memory-modal';
import {
  FactCell,
  KindCell,
  LastUsedCell,
  LayerCell,
  MemoryActionsCell,
  type MemoryRowAction,
  SourceCell,
} from './memory-cells';
import { MemoryFactModal } from './memory-fact-modal';
import { MemoryHistoryDialog } from './memory-history';

const COLUMNS = {
  fact: { id: 'fact', header: 'Fact', width: 'flex-1 min-w-0' },
  kind: { id: 'kind', header: 'Kind', width: 'w-24 shrink-0', hideAt: 'md' },
  layer: { id: 'layer', header: 'Who recalls it', width: 'w-64 shrink-0', hideAt: 'md' },
  source: { id: 'source', header: 'Source', width: 'w-52 shrink-0', hideAt: 'lg' },
  lastUsed: { id: 'lastUsed', header: 'Last used', width: 'w-44 shrink-0', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

type CellProps = { row: Row<MemoryEntry> };

function buildColumns(
  tab: MingoMemoryTab,
  customerNames: ReadonlyMap<string, string>,
  canOpenSource: (entry: MemoryEntry) => boolean,
  onAction: (entry: MemoryEntry, action: MemoryRowAction) => void,
): ColumnDef<MemoryEntry>[] {
  const forgotten = tab === 'forgotten';
  return [
    {
      id: COLUMNS.fact.id,
      header: COLUMNS.fact.header,
      cell: ({ row }: CellProps) => <FactCell entry={row.original} forgotten={forgotten} />,
      size: 420,
      meta: liveColumnMeta(COLUMNS.fact),
    },
    // The tab already says the kind on Rules and Notes.
    ...(forgotten
      ? [
          {
            id: COLUMNS.kind.id,
            header: COLUMNS.kind.header,
            cell: ({ row }: CellProps) => <KindCell entry={row.original} />,
            size: 100,
            meta: liveColumnMeta(COLUMNS.kind),
          },
        ]
      : []),
    {
      id: COLUMNS.layer.id,
      header: COLUMNS.layer.header,
      cell: ({ row }: CellProps) => <LayerCell entry={row.original} customerNames={customerNames} />,
      size: 260,
      meta: liveColumnMeta(COLUMNS.layer),
    },
    {
      id: COLUMNS.source.id,
      header: COLUMNS.source.header,
      cell: ({ row }: CellProps) => <SourceCell entry={row.original} />,
      size: 220,
      meta: liveColumnMeta(COLUMNS.source),
    },
    {
      id: COLUMNS.lastUsed.id,
      header: COLUMNS.lastUsed.header,
      cell: ({ row }: CellProps) => <LastUsedCell entry={row.original} />,
      size: 180,
      meta: liveColumnMeta(COLUMNS.lastUsed),
    },
    {
      id: COLUMNS.actions.id,
      cell: ({ row }: CellProps) => (
        <MemoryActionsCell
          entry={row.original}
          canOpenSource={canOpenSource(row.original)}
          onAction={action => onAction(row.original, action)}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(COLUMNS.actions, { gridKind: 'action' }),
    },
  ];
}

const EMPTY_TITLES: Record<MingoMemoryTab, string> = {
  rules: 'No rules yet. Add one here, or tell Mingo "remember this" in a chat.',
  notes: 'No notes yet. Mingo writes them after chats, for the customer the chat was about.',
  forgotten: 'Nothing forgotten.',
};

type RowDialogKind = 'edit' | 'promote' | 'forget' | 'delete' | 'history';

interface MemoryTableProps {
  tab: MingoMemoryTab;
  rows: readonly MemoryEntry[];
  totalCount: number;
  /** A search or a filter is set: an empty table says nothing matched instead of the tab's own empty line. */
  isFiltered: boolean;
  isPending: boolean;
  stickyHeaderOffset: string;
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps | null;
  /** The grid's saved layout key: the page's and a customer tab's tables keep their own. */
  storageKey: string;
}

/** The Memory table, and the dialogs its rows open (`useRowDialog`: they outlive a row a write removes). */
export function MemoryTable({
  tab,
  rows,
  totalCount,
  isFiltered,
  isPending,
  stickyHeaderOffset,
  pager,
  refresh,
  storageKey,
}: MemoryTableProps) {
  const loading = useLoadingScope();
  const customerNames = useMemoryCustomerNames(
    rows.flatMap(row => row.scope.organizationIds),
    !loading,
  );
  const tableGrid = useTableGrid(storageKey);
  const viewerId = useAuthStore(s => s.user?.id ?? null);
  const { restore } = useMemoryMutations();
  const { dialog, open, close } = useRowDialog<MemoryEntry, RowDialogKind>();

  // The source chat is the viewer's own only: a colleague's chat stays private, and its note shows its text alone.
  const canOpenSource = (entry: MemoryEntry) => {
    const dialogId = entry.source?.dialogId;
    if (!dialogId || !viewerId) return false;
    const writer = entry.author.kind === 'TECHNICIAN' ? entry.author : entry.source?.contributor;
    return writer?.userId === viewerId;
  };

  const onAction = (entry: MemoryEntry, action: MemoryRowAction) => {
    switch (action) {
      case 'restore':
        restore.mutate(entry);
        return;
      case 'openSource':
        if (entry.source?.dialogId) openMingoDialog(entry.source.dialogId);
        return;
      default:
        open(entry, action);
    }
  };

  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<MemoryEntry>(MEMORY_PAGE_SIZE) : null),
    [loading],
  );
  const table = useDataTable<MemoryEntry>({
    data: placeholderRows ?? (rows as MemoryEntry[]),
    columns: buildColumns(tab, customerNames, canOpenSource, onAction),
    getRowId: (row: MemoryEntry) => row.id,
    enableSorting: false,
  });

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={MEMORY_PAGE_SIZE}
        loadingCells={loading}
        stickyHeaderOffset={stickyHeaderOffset}
        itemName={tab === 'rules' ? 'rule' : tab === 'notes' ? 'note' : 'fact'}
        totalCount={totalCount}
        isPending={isPending}
        emptyState={oneLineEmptyState(
          isFiltered ? 'Nothing matches the search and filters. Try adjusting them.' : EMPTY_TITLES[tab],
        )}
        pager={loading ? null : pager}
        refresh={refresh}
      />
      {dialog && (dialog.kind === 'edit' || dialog.kind === 'promote') && (
        <MemoryFactModal
          // A new row or a new revision is a new form: its fields start from what is stored.
          key={`${dialog.row.id}:${dialog.row.currentRevisionId}:${dialog.kind}`}
          mode={dialog.kind}
          entry={dialog.row}
          customerNames={customerNames}
          isOpen={dialog.isOpen}
          onClose={close}
        />
      )}
      {dialog?.kind === 'history' && (
        <MemoryHistoryDialog entryId={dialog.row.id} isOpen={dialog.isOpen} onClose={close} />
      )}
      {dialog && (dialog.kind === 'forget' || dialog.kind === 'delete') && (
        <ForgetMemoryModal
          key={`${dialog.row.id}:${dialog.kind}`}
          entry={dialog.row}
          initial={dialog.kind}
          isOpen={dialog.isOpen}
          onClose={close}
        />
      )}
    </>
  );
}
