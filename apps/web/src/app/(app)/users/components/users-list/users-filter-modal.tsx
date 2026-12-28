'use client';

import { FilterModal } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { UserFilterOptions } from './use-user-filters';
import { filterGroups } from './users-table-columns';
import type { UsersTableFrameProps } from './users-table-frame';

interface UsersFilterModalProps extends Pick<
  UsersTableFrameProps,
  'organizationId' | 'selections' | 'onSelectionsChange' | 'filtersWindow'
> {
  filterOptions: UserFilterOptions;
}

/** The phone's filter window, over the table or over what stands in its place. */
export function UsersFilterModal({
  organizationId,
  filterOptions,
  selections,
  onSelectionsChange,
  filtersWindow,
}: UsersFilterModalProps) {
  return (
    <FilterModal
      isOpen={filtersWindow.open}
      onClose={filtersWindow.onClose}
      filterGroups={filterGroups(filterOptions, !!organizationId)}
      currentFilters={{ ...selections }}
      onFilterChange={filters =>
        onSelectionsChange({
          customer: filters.customer ?? [],
          status: filters.status ?? [],
          license: filters.license ?? [],
        })
      }
    />
  );
}
