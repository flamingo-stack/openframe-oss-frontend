'use client';

import { type AutoRefreshControlProps, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { MdmProfileStatus } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { routes } from '@/lib/routes';
import {
  CUSTOMERS_FILTER,
  profileListColumns,
  type ProfileListRow,
  STATUS_FILTER,
  withCustomersLabel,
} from './profile-list-columns';
import type { ProfileListItem } from './profile-row';
import { useProfileCustomers } from './use-profile-customers';

export const PROFILES_PAGE_SIZE = 20;

export interface ProfilesFilter {
  organizationIds: readonly string[];
  statuses: readonly MdmProfileStatus[];
}

export interface ProfilesPage {
  rows: readonly ProfileListItem[];
  totalCount: number;
  /** Every customer any profile is assigned to: the Customers filter's options, whatever the filters are. */
  customerIds: readonly string[];
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps | null;
}

/** The profiles list's rows: the loaded page, or one page of loading rows in the loading scope (`loading`). */
export function ProfilesRows({
  page,
  filter,
  onFilterChange,
  isPending,
  loading,
}: {
  page: ProfilesPage;
  filter: ProfilesFilter;
  onFilterChange: (next: ProfilesFilter) => void;
  isPending: boolean;
  loading: boolean;
}) {
  const grid = useTableGrid('mdm-profiles');
  const customers = useProfileCustomers(page.customerIds);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(
    { [CUSTOMERS_FILTER]: filter.organizationIds, [STATUS_FILTER]: filter.statuses },
    next =>
      onFilterChange({
        organizationIds: next[CUSTOMERS_FILTER],
        statuses: knownValues(MdmProfileStatus, next[STATUS_FILTER]),
      }),
  );
  // Memoized for its identity, not for speed: the table resets on new data, and this component redraws on its own.
  const rows = useMemo(
    () =>
      loading
        ? loadingPlaceholderRows<ProfileListRow>(PROFILES_PAGE_SIZE)
        : withCustomersLabel(page.rows, customers.options),
    [loading, page.rows, customers.options],
  );
  const table = useDataTable<ProfileListRow>({
    data: rows,
    columns: profileListColumns(customers.options),
    getRowId: row => row.id,
    state: { columnFilters },
    onColumnFiltersChange,
  });
  return (
    <LiveTable
      {...grid}
      table={table}
      pageSize={PROFILES_PAGE_SIZE}
      loadingCells={loading}
      itemName="result"
      totalCount={page.totalCount}
      isPending={isPending}
      pager={page.pager}
      refresh={page.refresh}
      rowHref={row => routes.monitoring.profile(row.id)}
    />
  );
}
