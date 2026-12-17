'use client';

import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  AutoRefreshControl,
  type AutoRefreshControlProps,
  DataTable,
  Input,
  LoadingWhen,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { DeviceLogLevelChips } from '@/app/(app)/devices/components/tabs/device-logs/device-log-level-chips';
import { DeviceLogRangeSelect } from '@/app/(app)/devices/components/tabs/device-logs/device-log-range-select';
import type { DeviceLogFilters } from '@/app/(app)/devices/hooks/use-device-log-filters';
import { OrganizationFilter } from '@/app/(app)/tickets/components/organization-filter';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { TROUBLESHOOTING_PICK_LIMIT } from '../utils/troubleshooting-params';
import { DeviceFilter } from './device-filter';

interface TroubleshootingToolbarProps {
  /**
   * Whether "Show All Customers" is offered. `loading` keeps its cell as a
   * placeholder so the row does not re-flow when the answer lands.
   */
  customerFilter: FeatureFlagGate;
  /** The picked customers' organizationIds; empty = every customer. */
  customers: string[];
  onCustomersChange: (customers: string[]) => void;
  /** The picked machineIds; empty = every device in the tenant. */
  devices: string[];
  onDevicesChange: (devices: string[]) => void;
  filters: DeviceLogFilters;
  /** The list's auto-refresh picker (`useAutoRefresh`), the control every table has; it sits beside the range. */
  refresh: AutoRefreshControlProps;
}

/**
 * The pickers in one row (the range with the auto-refresh picker every table
 * has), the search box under them, the level chips last. Refresh is the page
 * header's. Outside the list's Suspense so the search box keeps focus. The table frame's pinned toolbar: render it as
 * a direct child of the `DataTable.Frame` around the list, and the list's column header pins flush under it.
 */
export function TroubleshootingToolbar({
  customerFilter,
  customers,
  onCustomersChange,
  devices,
  onDevicesChange,
  filters,
  refresh,
}: TroubleshootingToolbarProps) {
  // The device picker offers the picked customers' devices only, once the customer filter is live.
  const organizationIds = customerFilter === 'on' && customers.length > 0 ? customers : undefined;

  return (
    // The bottom padding is the frame's gap, taken back: pinned, the bar keeps that room above the column header.
    <DataTable.Frame.Toolbar className="-mb-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-m)] pb-[var(--spacing-system-l)]">
      <div
        className={cn(
          'grid grid-cols-1 gap-[var(--spacing-system-mf)] content-md:grid-cols-2',
          customerFilter === 'off' ? 'content-lg:grid-cols-2' : 'content-lg:grid-cols-3',
        )}
      >
        {/* Until the flag answers, the picker draws its own skeleton in the loading scope. */}
        {customerFilter !== 'off' && (
          <LoadingWhen loading={customerFilter === 'loading'}>
            <OrganizationFilter value={customers} onChange={onCustomersChange} maxItems={TROUBLESHOOTING_PICK_LIMIT} />
          </LoadingWhen>
        )}
        <DeviceFilter value={devices} onChange={onDevicesChange} organizationIds={organizationIds} />
        <div className="flex flex-wrap items-center gap-[var(--spacing-system-xs)]">
          <DeviceLogRangeSelect
            range={filters.range}
            onRangeChange={filters.changeRange}
            customRange={filters.customRange}
            onCustomRangeChange={filters.changeCustomRange}
            pickerBounds={filters.pickerBounds}
            triggerClassName="min-w-[180px] flex-1"
            pickerClassName="min-w-[220px] flex-1"
          />
          <AutoRefreshControl {...refresh} className="shrink-0" />
        </div>
      </div>
      <Input
        userValue
        placeholder="Search for Log"
        aria-label="Search device logs"
        value={filters.search}
        onChange={event => filters.setSearch(event.target.value)}
        startAdornment={<SearchIcon className="h-4 w-4 content-md:h-6 content-md:w-6" />}
        error={filters.searchError ?? undefined}
      />
      <DeviceLogLevelChips selectedLevels={filters.selectedLevels} onToggleLevel={filters.toggleLevel} />
    </DataTable.Frame.Toolbar>
  );
}
