'use client';

import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  AutoRefreshControl,
  type AutoRefreshControlProps,
  DataTable,
  type DateRange,
  Input,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { DeviceLogLevel } from '@/generated/schema-enums';
import type { DeviceLogRange } from '../../../utils/device-log-time';
import { DeviceLogLevelChips } from './device-log-level-chips';
import { DeviceLogRangeSelect } from './device-log-range-select';

interface DeviceLogsToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  /** Why the typed text is not applied; shown under the box. */
  searchError: string | null;
  /** Empty = every level. */
  selectedLevels: ReadonlyArray<DeviceLogLevel>;
  onToggleLevel: (level: DeviceLogLevel) => void;
  range: DeviceLogRange;
  onRangeChange: (range: DeviceLogRange) => void;
  customRange: DateRange | undefined;
  onCustomRangeChange: (range: DateRange | undefined) => void;
  pickerBounds: { fromDate: Date; toDate: Date };
  /** The list's auto-refresh picker (`useAutoRefresh`), the control every table has; it sits beside the range. */
  refresh: AutoRefreshControlProps;
  /** The device is still loading: the real bar, locked. */
  disabled?: boolean;
}

/**
 * Search, then level chips, the range and the auto-refresh picker (the control every table has). Outside the list's
 * Suspense so the search box keeps focus. The table frame's pinned toolbar: render it as a direct child of the
 * `DataTable.Frame` around the list, and the list's column header pins flush under it.
 */
export function DeviceLogsToolbar({
  search,
  onSearchChange,
  searchError,
  selectedLevels,
  onToggleLevel,
  range,
  onRangeChange,
  customRange,
  onCustomRangeChange,
  pickerBounds,
  refresh,
  disabled = false,
}: DeviceLogsToolbarProps) {
  return (
    // The bottom padding is the frame's gap, taken back: pinned, the bar keeps that room above the column header.
    <DataTable.Frame.Toolbar className="-mb-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-m)] pb-[var(--spacing-system-l)]">
      <Input
        userValue
        placeholder="Search for Log"
        aria-label="Search device logs"
        value={search}
        onChange={event => onSearchChange(event.target.value)}
        startAdornment={<SearchIcon className="h-4 w-4 content-md:h-6 content-md:w-6" />}
        error={searchError ?? undefined}
        disabled={disabled}
      />

      <div className="flex flex-col gap-[var(--spacing-system-s)] content-md:flex-row content-md:items-center content-md:justify-between">
        <DeviceLogLevelChips selectedLevels={selectedLevels} onToggleLevel={onToggleLevel} disabled={disabled} />

        <div className="flex flex-wrap items-center gap-[var(--spacing-system-xs)]">
          <DeviceLogRangeSelect
            range={range}
            onRangeChange={onRangeChange}
            customRange={customRange}
            onCustomRangeChange={onCustomRangeChange}
            pickerBounds={pickerBounds}
            disabled={disabled}
            triggerClassName="min-w-[180px] flex-1 content-md:w-[200px] content-md:flex-none"
            pickerClassName="min-w-[220px] flex-1 content-md:w-[290px] content-md:flex-none"
          />
          <AutoRefreshControl {...refresh} disabled={disabled} className="shrink-0" />
        </div>
      </div>
    </DataTable.Frame.Toolbar>
  );
}
