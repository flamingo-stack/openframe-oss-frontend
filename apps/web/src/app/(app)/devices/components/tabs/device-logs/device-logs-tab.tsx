'use client';

import { DataTable, LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useDeferredLogList } from '../../../hooks/use-deferred-log-list';
import { DEVICE_LOG_PARAM_SCHEMA, useDeviceLogFilters } from '../../../hooks/use-device-log-filters';
import type { Device } from '../../../types/device.types';
import { DeviceLogDrawer } from './device-log-drawer';
import type { DeviceLogEntry } from './device-log-entry';
import { DeviceLogWindowLine } from './device-log-window-line';
import { DeviceLogsList } from './device-logs-list';
import { DeviceLogsToolbar } from './device-logs-toolbar';

interface DeviceLogsTabProps {
  /** Null while the device is read: the tab is drawn in the page's loading scope. */
  device: Device | null;
}

/** Device details → Device Logs. Filters ride the URL under `log*` keys, apart from the Overview logs table's. */
export function DeviceLogsTab({ device }: DeviceLogsTabProps) {
  // The device has not answered: the toolbar draws locked and the list its own skeleton.
  const loading = useLoadingScope();
  const machineId = device?.machineId || device?.id || '';
  const filters = useDeviceLogFilters(useApiParams(DEVICE_LOG_PARAM_SCHEMA));
  const { filter, anchor } = filters;

  // The anchor is part of the key: a custom range does not depend on it, and Refresh must still make a new list.
  const list = useMemo(
    () => ({ key: `${machineId}|${anchor}|${JSON.stringify(filter)}`, machineIds: [machineId], filter }),
    [machineId, anchor, filter],
  );
  const { deferredList, isPending } = useDeferredLogList(list);

  // The list's auto-refresh, as on every table: the picker beside the search, its interval in the URL (`logRefresh`). The
  // list re-reads its head at it; a range that ended before now has nothing new to read.
  const { control: refresh, intervalMs } = useAutoRefresh({ prefix: 'log' });
  // Kept here, above the list: an open drawer does not close with a line that leaves it.
  const [selected, setSelected] = useState<{ key: string; entry: DeviceLogEntry } | null>(null);

  return (
    // The toolbar pins, and the table's column header pins flush under it (`DataTable.Frame`).
    <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
      <DeviceLogsToolbar
        filters={filters}
        onApply={picks => filters.applyPicks(picks)}
        onResetFilters={filters.resetFilters}
        refresh={refresh}
        disabled={loading}
      />
      <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
        <DeviceLogWindowLine text={filters.timeWindow.text} />
        {/* The list's layout follows the app's table flag; a section of the device's page, so the page scrolls. The
          deferred key: the live one would remount a failed list and re-send it. */}
        <TableLayoutScope>
          <ContentErrorBoundary label="DeviceLogsTab" message="Couldn't load device logs." resetKey={deferredList.key}>
            {/* The deferred list trails the live one by the debounce: right after the device answers it still holds the
              empty machine id the loading state was built with. The list stays in its loading form (and asks for
              nothing) until the deferred list carries the real one. */}
            <LoadingWhen loading={!deferredList.machineIds[0]}>
              <DeviceLogsList
                listKey={deferredList.key}
                machineIds={deferredList.machineIds}
                filter={deferredList.filter}
                // '' while the device is read: one device's columns from the first frame, never the tenant-wide set.
                deviceHostname={device?.hostname ?? ''}
                isPending={isPending}
                levelFilter={{ levels: filters.levels, onChange: filters.changeLevels }}
                refreshMs={filters.rangeClosed ? null : intervalMs}
                hasFilters={filters.hasFilters}
                onResetFilters={filters.resetFilters}
                selectedKey={selected?.key ?? null}
                onSelect={(key, entry) => setSelected({ key, entry })}
              />
            </LoadingWhen>
          </ContentErrorBoundary>
        </TableLayoutScope>
      </div>
      {device && (
        <DeviceLogDrawer entry={selected?.entry ?? null} onClose={() => setSelected(null)} deviceId={machineId} />
      )}
    </DataTable.Frame>
  );
}
