'use client';

import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect } from 'react';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import type { UserRow } from './user-row-cells';
import { UsersFilterModal } from './users-filter-modal';
import { buildColumns } from './users-table-columns';
import { type UsersRowsPage, UsersTable, type UsersTableFrameProps } from './users-table-frame';

export interface UsersRowsProps extends Omit<UsersTableFrameProps, 'position'> {
  /** A funnel narrows the list (its filter is sent): a miss keeps the table instead of the page's empty state. */
  filtered: boolean;
  page: UsersRowsPage<UserRow>;
  /** No user at all (not a search or funnel miss) — the view drops its toolbar. */
  onEmptyChange: (isEmpty: boolean) => void;
}

/** The rows of Tenant Management's list, from the page they are handed: no query, so they also draw in a loading scope. */
export function UsersRows({ filtered, page, onEmptyChange, ...frame }: UsersRowsProps) {
  const { organizationId, debouncedSearch, isPending } = frame;
  const loading = useLoadingScope();
  // The global list and a customer's tab draw different columns, so each keeps its own saved layout.
  const tableGrid = useTableGrid(organizationId ? 'customer-users' : 'directory-users');

  // A search or a funnel that finds nothing keeps the table; no user at all gets the page's empty state. An empty LATER
  // page (a cursor about to be dropped) keeps the table and its pager.
  const isFirstPage = page.pager?.isFirstPage ?? true;
  const showEmptyState =
    !loading && !debouncedSearch && !filtered && !isPending && isFirstPage && page.rows.length === 0;

  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No users yet"
        description={
          organizationId
            ? // Figma 733:98943's empty frame.
              'This customer’s users will appear here.'
            : 'Users of your connected Microsoft 365 and Google Workspace tenants will be listed here.'
        }
      />
    );
  }

  return (
    <>
      <UsersTable
        tableGrid={tableGrid}
        columns={buildColumns(page.filterOptions, !!organizationId)}
        page={page}
        selections={frame.selections}
        onSelectionsChange={frame.onSelectionsChange}
        isPending={isPending}
        emptyState={oneLineEmptyState(
          debouncedSearch
            ? `No users found matching "${debouncedSearch}". Try adjusting your search.`
            : 'No users match the selected filters. Try adjusting your filters.',
        )}
      />
      <UsersFilterModal {...frame} filterOptions={page.filterOptions} />
    </>
  );
}
