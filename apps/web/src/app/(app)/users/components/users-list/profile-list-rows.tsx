'use client';

import { SearchIcon, UsersGroupIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { EmptyState, type EmptyStateProps, oneLineEmptyState } from '@/app/components/shared';
import { PendingDim } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import type { ProfileListRow } from './profile-list-cells';
import { profileColumns } from './profile-list-columns';
import { DEPROVISIONED_STATUS, LEFT_OUT_STATUS, type ProfileListQuery } from './profiles-filter';
import { useMarkAccountAsPerson } from './use-mark-account-as-person';
import type { UserFilterOptions } from './use-user-filters';
import { UsersFilterModal } from './users-filter-modal';
import { type UsersRowsPage, UsersTable, type UsersTableFrameProps } from './users-table-frame';

const NO_USERS: EmptyStateProps = {
  icon: <UsersGroupIcon />,
  title: 'No users yet',
  description: 'Users appear here after a Microsoft 365 or Google Workspace sync. You can also add a contact.',
};

const noMatch = (search: string): EmptyStateProps => ({
  icon: <SearchIcon />,
  title: `No users match “${search}”`,
  description: 'Search by name, email or phone number.',
});

const NO_FILTER_MATCH = oneLineEmptyState('No users match the selected filters. Try adjusting your filters.');

/**
 * The people the list never shows on its own: the deprovisioned and the left out. The Status filter is the way to them,
 * so a list that has some keeps its table, whose header holds that filter.
 */
function hasPeopleBehindStatus({ statuses }: UserFilterOptions): boolean {
  return statuses.some(
    ({ value, count }) =>
      (value === DEPROVISIONED_STATUS || value === LEFT_OUT_STATUS) && count !== undefined && count > 0,
  );
}

/** The viewer's saved column layout, one per column set. */
function settingsKey(customerScoped: boolean, leftOut: boolean): string {
  if (leftOut) return customerScoped ? 'customer-left-out' : 'left-out';
  return customerScoped ? 'customer-profiles' : 'profiles';
}

interface ProfileListRowsProps extends Omit<UsersTableFrameProps, 'position'> {
  /** Deferred funnel selection the page was read with; null when nothing is ticked. */
  query: ProfileListQuery | null;
  page: UsersRowsPage<ProfileListRow>;
  /** The page was read with no cursor. An empty later page is a cursor about to be dropped, not an empty list. */
  isFirstPage: boolean;
}

/** The rows of the profiles list, from the page they are handed: no query, so they also draw in a loading scope. */
export function ProfileListRows({ query, page, isFirstPage, ...frame }: ProfileListRowsProps) {
  const { organizationId, debouncedSearch, selections, onSelectionsChange, isPending } = frame;
  const { rows, filterOptions } = page;
  const loading = useLoadingScope();
  const leftOut = query?.list === 'leftOut';
  // Figma "IAM" 1.8.
  const tableGrid = useTableGrid(settingsKey(!!organizationId, leftOut), { resetToDefault: true });
  const { markAsPerson, markingIds } = useMarkAccountAsPerson();
  // Marking writes a person, a Cloud tenants record (RBAC): drawn disabled without its Manage.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');

  const narrowedState = query ? NO_FILTER_MATCH : NO_USERS;
  const emptyState = debouncedSearch ? noMatch(debouncedSearch) : narrowedState;
  const standsAlone = !loading && !query && isFirstPage && rows.length === 0 && !hasPeopleBehindStatus(filterOptions);

  return (
    <>
      {standsAlone ? (
        <PendingDim isPending={isPending}>
          <EmptyState {...emptyState} />
        </PendingDim>
      ) : (
        <UsersTable
          tableGrid={tableGrid}
          columns={profileColumns({
            options: filterOptions,
            customerScoped: !!organizationId,
            grid: tableGrid.layout === 'grid',
            wideStatus: leftOut || (query?.list === 'profiles' && query.filter.deprovisioned === true),
            markAsPerson: leftOut ? { markingIds, onMark: markAsPerson, requires: manage } : null,
          })}
          page={page}
          selections={selections}
          onSelectionsChange={onSelectionsChange}
          isPending={isPending}
          emptyState={emptyState}
        />
      )}
      <UsersFilterModal {...frame} filterOptions={filterOptions} />
    </>
  );
}
