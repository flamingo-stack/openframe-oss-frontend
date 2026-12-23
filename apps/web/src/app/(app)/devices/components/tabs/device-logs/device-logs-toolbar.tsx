'use client';

import {
  AutoRefreshControl,
  type AutoRefreshControlProps,
  DataTable,
  TagSearchInput,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { FilterButton } from '@/app/components/shared/filter-button';
import type { DeviceLogFilters } from '../../../hooks/use-device-log-filters';
import { DeviceLogsFilterModal, type DeviceLogsModalPicks, type DeviceLogsScope } from './device-logs-filter-modal';

interface DeviceLogsToolbarProps {
  filters: DeviceLogFilters;
  /** A list spanning several devices only: its customers and devices, and how one of them is taken back. */
  scope?: DeviceLogsScope & {
    onRemoveCustomer: (organizationId: string) => void;
    onRemoveDevice: (machineId: string) => void;
  };
  /** The filter modal's Apply and Reset: one URL write. */
  onApply: (picks: DeviceLogsModalPicks) => void;
  /** Every filter and the search text: the box's clear button. */
  onResetFilters: () => void;
  /** The list's auto-refresh picker (`useAutoRefresh`), the control every table has. */
  refresh: AutoRefreshControlProps;
  /** The device is still loading: the real bar, locked. */
  disabled?: boolean;
}

interface FilterChip {
  value: string;
  label: string;
  remove: () => void;
}

const PLACEHOLDER = 'Search for Log';

/**
 * One row above a device-log list: the search box with a chip per filter in effect, the button of the filter modal, the
 * auto-refresh picker. A device's Device Logs tab and Troubleshooting share it. Outside the list's Suspense so the
 * search box keeps focus. The table frame's pinned toolbar: render it as a direct child of the `DataTable.Frame` around
 * the list, and the list's column header pins flush under it.
 */
export function DeviceLogsToolbar({
  filters,
  scope,
  onApply,
  onResetFilters,
  refresh,
  disabled = false,
}: DeviceLogsToolbarProps) {
  const [modalOpen, setModalOpen] = useState(false);
  // Read when the modal opens, not on render: on a page left open overnight the custom range still offers today.
  const [openedAt, setOpenedAt] = useState(() => Date.now());

  const { levels, range, customRange, defaultRange } = filters;
  const customers = scope?.customers ?? [];
  const devices = scope?.devices ?? [];
  const rangeSet = range !== defaultRange;

  const chips: FilterChip[] = [
    ...customers.map(({ value, label }) => ({
      value: `customer:${value}`,
      label,
      remove: () => scope?.onRemoveCustomer(value),
    })),
    ...devices.map(({ value, label }) => ({
      value: `device:${value}`,
      label,
      remove: () => scope?.onRemoveDevice(value),
    })),
    ...(rangeSet
      ? [
          {
            value: 'range',
            label: filters.timeWindow.label,
            remove: () => filters.applyPicks({ levels, range: defaultRange, customRange: undefined }),
          },
        ]
      : []),
    ...levels.map(level => ({
      value: `level:${level}`,
      label: level,
      remove: () => filters.changeLevels(levels.filter(item => item !== level)),
    })),
  ];
  const activeCount = [customers.length > 0, devices.length > 0, rangeSet, levels.length > 0].filter(Boolean).length;

  return (
    <>
      {/* Both paddings are the page's gaps, taken back: pinned, the bar keeps room above the column header, and over the
        filter button for its badge, which stands out of it. */}
      <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-xxs)] py-[var(--spacing-system-l)]">
        <div className="flex items-center gap-[var(--spacing-system-xs)]">
          {/* The box takes `className`, its wrapper does not: the wrapper is what has to fill the row. */}
          <div className="min-w-0 flex-1">
            <TagSearchInput
              tags={chips}
              searchValue={filters.search}
              onSearchChange={filters.setSearch}
              onTagRemove={value => chips.find(chip => chip.value === value)?.remove()}
              onClearAll={onResetFilters}
              // The same words with and without chips: they are the box's only name.
              placeholder={PLACEHOLDER}
              addMorePlaceholder={PLACEHOLDER}
              disabled={disabled}
            />
          </div>
          <FilterButton
            activeCount={activeCount}
            onClick={() => {
              setOpenedAt(Date.now());
              setModalOpen(true);
            }}
            disabled={disabled}
          />
          <AutoRefreshControl {...refresh} disabled={disabled} className="shrink-0" />
        </div>
        {filters.searchError && (
          <p role="alert" className="text-ods-error text-h6">
            {filters.searchError}
          </p>
        )}
      </DataTable.Frame.Toolbar>
      <DeviceLogsFilterModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        applied={{
          customers: customers.map(({ value }) => value),
          devices: devices.map(({ value }) => value),
          levels,
          range,
          customRange,
        }}
        scope={scope}
        defaultRange={defaultRange}
        openedAt={openedAt}
        onApply={onApply}
      />
    </>
  );
}
