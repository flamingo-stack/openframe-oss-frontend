'use client';

import { Filter02Icon, PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type DateFilterResult,
  type DateRange,
  FilterModal,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { NO_ITEMS, noop } from '@/app/components/shared';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { OrganizationSortField, SortDirection } from '@/generated/schema-enums';
import { dateRangeFromParams, dateRangeToInstantBounds, toDayParam } from '@/lib/date-filter-params';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { type CustomersDateFilter, CustomersSearchInput } from './customers-table-columns';
import { CUSTOMERS_PAGE_SIZE, type CustomersQuery, CustomersTableList } from './customers-table-list';

interface CustomersTableProps {
  /** The tab's customers: `ACTIVE` or `ARCHIVED` (the API's default is ACTIVE). */
  status?: string;
}

/**
 * `/customers` (one tab each for active and archived customers): owns the URL state (search, the last-activity range
 * and sort, the pager's cursor) and the sticky toolbar; the rows suspend below it (`CustomersTableList`, which runs
 * the page's query). A top-level page, so no prefix. A
 * change to the search or the date filter drops the cursor in the SAME URL write (one history entry on page 2+, so
 * Back returns to the old view); the page's tab switch drops it too (a remount does not trip `resetOn`).
 */
export function CustomersTable({ status }: CustomersTableProps) {
  const router = useRouter();

  const { params, setParam, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      dateFrom: { type: 'string', default: '' },
      dateTo: { type: 'string', default: '' },
      sortDirection: { type: 'string', default: 'desc' },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const pager = useCursorPager({
    pageSize: CUSTOMERS_PAGE_SIZE,
    ...PAGED_LISTS.organizations,
    resetOn: JSON.stringify(params),
  });

  // Local search keeps typing responsive; the shared hook debounces it to the URL param and guards the back/forward
  // sync-down against clobbering typing.
  const { search: localSearch, setSearch: setLocalSearch } = useSearchParam(
    params.search,
    value => setParam('search', value),
    500,
  );
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [isEmpty, setIsEmpty] = useState(false);

  // Applied last-activity filter restored from the URL
  const dateRange: DateRange | undefined = useMemo(
    () => dateRangeFromParams(params.dateFrom, params.dateTo),
    [params.dateFrom, params.dateTo],
  );
  const sortDirection: 'asc' | 'desc' = params.sortDirection === 'asc' ? 'asc' : 'desc';

  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const query: CustomersQuery = useMemo(() => {
    const bounds = dateRangeToInstantBounds(dateRange);
    return {
      filter: {
        ...(status ? { status } : {}),
        ...(bounds.from ? { lastActivityFrom: bounds.from } : {}),
        ...(bounds.to ? { lastActivityTo: bounds.to } : {}),
      },
      orderBy: {
        field: OrganizationSortField.LAST_ACTIVITY,
        direction: sortDirection === 'asc' ? SortDirection.ASC : SortDirection.DESC,
      },
    };
  }, [status, dateRange, sortDirection]);

  // Deferred query variables: on a search, date or page interaction the table keeps the current rows on screen (dimmed)
  // while the next answer is read. The query reads the search from the URL, not the box's debounced value: the URL
  // write that carries a new search drops the cursor in the same navigation, so the two never meet in one request.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    query,
    params.search,
    pager.variables,
  );

  const handleDateFilterApply = useCallback(
    (result: DateFilterResult) => {
      setParams({
        // Default direction stays out of the URL
        sortDirection: result.sort === 'desc' ? '' : result.sort,
        dateFrom: result.range?.from ? toDayParam(result.range.from) : '',
        dateTo: result.range?.to ? toDayParam(result.range.to) : '',
      });
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    },
    [setParams],
  );

  const dateFilter: CustomersDateFilter = useMemo(
    () => ({ sortDirection, range: dateRange, onApply: handleDateFilterApply }),
    [sortDirection, dateRange, handleDateFilterApply],
  );

  const handleAddCustomer = useCallback(() => {
    router.push(routes.customers.new);
  }, [router]);
  // RBAC: creating a customer needs Manage on Customers; without it the button is drawn disabled with the reason.
  const manageCustomers = usePermissionRequirement('CUSTOMERS_MANAGE');

  const actions = useMemo(
    () => [
      {
        label: 'Add Customer',
        icon: <PlusCircleIcon size={24} className={isEmpty ? 'text-ods-text-on-accent' : 'text-ods-text-secondary'} />,
        onClick: handleAddCustomer,
        variant: (isEmpty ? 'accent' : 'outline') as 'accent' | 'outline',
        requires: manageCustomers,
      },
    ],
    [handleAddCustomer, isEmpty, manageCustomers],
  );

  return (
    <PageLayout
      title="Customers"
      actions={actions}
      actionsVariant="icon-buttons"
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      contentClassName="flex flex-col"
    >
      <div style={containerStyle}>
        {!isEmpty && (
          <div
            ref={toolbarRef}
            className={cn(
              'sticky top-0 z-20 flex items-center gap-[var(--spacing-system-m)]',
              '-mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] bg-ods-bg p-[var(--spacing-system-l)]',
            )}
          >
            <div className="min-w-0 flex-1">
              <CustomersSearchInput value={localSearch} onChange={setLocalSearch} />
            </div>
            <Button
              variant="outline"
              size="icon"
              className="content-md:hidden"
              onClick={() => setMobileFilterOpen(true)}
              aria-label="Open filters"
              leftIcon={<Filter02Icon className="text-ods-text-primary" />}
            />
          </div>
        )}

        <CustomersTableList
          query={deferredFilters}
          search={deferredSearch}
          hasDateRange={!!deferredFilters.filter.lastActivityFrom || !!deferredFilters.filter.lastActivityTo}
          isPending={isPending}
          pager={pager}
          pageVariables={deferredPage}
          stickyHeaderOffset={stickyHeaderOffset}
          dateFilter={dateFilter}
          onEmptyChange={setIsEmpty}
        />
      </div>

      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filterGroups={NO_ITEMS}
        onFilterChange={noop}
        dateFilter={{
          title: 'Last Activity',
          sort: sortDirection,
          range: dateRange,
          onChange: handleDateFilterApply,
        }}
      />
    </PageLayout>
  );
}
