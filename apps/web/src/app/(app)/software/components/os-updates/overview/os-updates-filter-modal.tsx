'use client';

import { FilterModal } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { OS_UPDATES_COLUMNS, OS_UPDATES_FILTER_KEYS } from './os-updates-columns';
import type { OsUpdatesFilterOptions } from './os-updates-filter-options';

interface OsUpdatesFilterModalProps {
  options: OsUpdatesFilterOptions;
  list: Pick<SoftwareListFrameRenderProps, 'filtersOpen' | 'onFiltersClose' | 'selections' | 'onSelectionsChange'>;
}

/**
 * The Type and Severity funnels for a narrow content area, where their columns are hidden: the filter button beside
 * the search opens them, with the same options and the same URL params as the funnels.
 */
export function OsUpdatesFilterModal({ options, list }: OsUpdatesFilterModalProps) {
  return (
    <FilterModal
      isOpen={list.filtersOpen}
      onClose={list.onFiltersClose}
      filterGroups={[
        { column: OS_UPDATES_COLUMNS.classification, options: options.classifications },
        { column: OS_UPDATES_COLUMNS.severity, options: options.severities },
      ].map(({ column, options: groupOptions }) => ({
        id: column.id,
        title: column.header,
        options: groupOptions.map(option => ({ id: String(option.value), label: option.label, count: option.count })),
      }))}
      currentFilters={Object.fromEntries(Object.entries(list.selections).map(([key, values]) => [key, [...values]]))}
      onFilterChange={filters =>
        list.onSelectionsChange(
          Object.fromEntries(OS_UPDATES_FILTER_KEYS.map(key => [key, (filters[key] as string[] | undefined) ?? []])),
        )
      }
    />
  );
}
