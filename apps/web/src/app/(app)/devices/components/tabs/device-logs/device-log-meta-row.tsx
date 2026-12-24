'use client';

import {
  AutoRefreshControl,
  type AutoRefreshControlProps,
  DataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';

interface DeviceLogMetaRowProps {
  /** The time window the list shows, in words: always there, also at the default no chip names. */
  text: string;
  /** The list's auto-refresh picker (`useAutoRefresh`), the control every table has. */
  refresh: AutoRefreshControlProps;
  /** The device is still loading: the picker is drawn, locked. */
  disabled?: boolean;
}

/**
 * The row right above a device-log list, as on every table: what it shows on the left, the auto-refresh picker on the
 * right. Outside the list's Suspense, so an open picker outlives a new list; it scrolls away with the rows.
 */
export function DeviceLogMetaRow({ text, refresh, disabled = false }: DeviceLogMetaRowProps) {
  return (
    <DataTable.Meta actions={<AutoRefreshControl {...refresh} disabled={disabled} />}>
      <p className="min-w-0 text-ods-text-secondary text-h6">{text}</p>
    </DataTable.Meta>
  );
}
