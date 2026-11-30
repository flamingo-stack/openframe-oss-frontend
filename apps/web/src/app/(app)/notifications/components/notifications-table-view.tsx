'use client';

import { getApprovalMeta, isApprovalNotification } from '@flamingo-stack/openframe-frontend-core';
import { BellCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type NoDataProps, useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useMemo } from 'react';
import { EmptyState } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useGridTableProps } from '@/app/hooks/use-table-layout';
import { NotificationApprovalSubRow } from './notification-approval-subrow';
import { buildNotificationColumns, type NotificationRow } from './notifications-columns';

/** Rows per page of either tab. */
export const NOTIFICATIONS_SECTION_PAGE_SIZE = 50;
const HISTORY_RETENTION_NOTE = 'Notification history is retained for 30 days, then permanently deleted.';

/**
 * The key the grid table keeps the viewer's column layout under (hidden columns, their order, resized widths): one per
 * list, so the unread list and the history are laid out apart.
 */
export const tableStorageKey = (rowVariant: 'unread' | 'read') => `notifications-${rowVariant}`;

export function sectionLoadingLabel(rowVariant: 'unread' | 'read'): string {
  return rowVariant === 'unread' ? 'Loading unread notifications' : 'Loading notifications';
}

/** The approval block under a row: an approval request's own, and its loading form under a placeholder row. */
function approvalBlock(
  item: NotificationRow,
  { loading, onResolved }: { loading: boolean; onResolved?: (id: string) => void },
) {
  // A placeholder row (the table still loading) carries no notification: it draws the approval block's loading
  // form, because a typical notification is an approval request (45 of 50 in a measured tenant).
  if (!item.notification) return loading ? <NotificationApprovalSubRow notification={null} /> : null;
  if (!isApprovalNotification(item.notification) || !getApprovalMeta(item.notification)) return null;
  return <NotificationApprovalSubRow notification={item.notification} onResolved={onResolved} />;
}

interface SectionTableViewProps {
  rows: NotificationRow[];
  rowVariant: 'unread' | 'read';
  searchValue: string;
  onMarkRead?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** The page's pager (First · Previous · Next and the range); `null` while the first page is read; omitted: none. */
  pager?: CursorPagerFooterProps | null;
  /** The server's count across all pages (`filteredCount`). */
  totalCount?: number;
  /** The rows are the previous page's while the next one is read: dimmed. */
  isPending?: boolean;
  stickyHeaderOffset: string;
}

/**
 * The notifications table, from props only. In a loading scope it holds one full page of placeholder rows
 * (`NOTIFICATIONS_SECTION_PAGE_SIZE`) drawn with its real cells under its real header.
 */
export function SectionTableView({
  rows,
  rowVariant,
  searchValue,
  onMarkRead,
  onDelete,
  pager,
  totalCount,
  isPending = false,
  stickyHeaderOffset,
}: SectionTableViewProps) {
  const loading = useLoadingScope();
  // Card rows, or the grid table where the app's table flag is on. The list is one section of its page (the history
  // has a note under it), so the grid states no height: the page scrolls and the header sticks.
  const tableGrid = useGridTableProps(tableStorageKey(rowVariant));

  const columns = useMemo(
    () => buildNotificationColumns({ rowVariant, onMarkRead, onDelete, layout: tableGrid.layout }),
    [rowVariant, onMarkRead, onDelete, tableGrid.layout],
  );

  // The block under a row. In the grid the table gives it the visible table's width (the lib's sub-row, from 0.0.911):
  // a long line wraps and never widens the table, and on a narrow screen the block stays in view while the cells
  // scroll sideways. So it takes no width of its own here.
  const renderSubRow = useCallback(
    (item: NotificationRow) =>
      approvalBlock(item, { loading, onResolved: rowVariant === 'unread' ? onMarkRead : undefined }),
    [rowVariant, onMarkRead, loading],
  );

  // In a loading scope the table holds one page of placeholder rows, drawn with the real cells (each cell draws its
  // own loading form).
  const loadingRows = useMemo(
    () => (loading ? loadingPlaceholderRows<NotificationRow>(NOTIFICATIONS_SECTION_PAGE_SIZE) : null),
    [loading],
  );

  const table = useDataTable<NotificationRow>({
    data: loadingRows ?? rows,
    columns,
    getRowId: row => row.id,
  });

  const trimmedSearch = searchValue.trim();
  const emptyState: NoDataProps = trimmedSearch
    ? {
        title: `No notifications found matching "${trimmedSearch}".`,
        description: 'Try adjusting your search.',
      }
    : {
        icon: <BellCheckIcon size={24} className="text-ods-text-secondary" />,
        title: rowVariant === 'unread' ? 'No new notifications' : 'No notifications history',
        description:
          rowVariant === 'read' ? HISTORY_RETENTION_NOTE : "You're all up to date with system alerts and messages.",
      };

  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager, so First stays reachable.
  if (!loading && rows.length === 0 && (pager?.isFirstPage ?? true)) {
    return <EmptyState {...emptyState} />;
  }

  return (
    <>
      <LiveTable
        table={table}
        pageSize={NOTIFICATIONS_SECTION_PAGE_SIZE}
        stickyHeaderOffset={stickyHeaderOffset}
        layout={tableGrid.layout}
        settings={tableGrid.settings}
        itemName="result"
        totalCount={totalCount}
        isPending={isPending}
        renderSubRow={renderSubRow}
        loadingSubRows
        pager={pager}
        loadingCells={loading}
      />
      {rowVariant === 'read' && (
        <p className="mt-[var(--spacing-system-l)] text-center text-ods-text-secondary text-h6">
          {HISTORY_RETENTION_NOTE}
        </p>
      )}
    </>
  );
}
