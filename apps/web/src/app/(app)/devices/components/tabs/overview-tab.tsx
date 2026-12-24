'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { LogsTable, type LogsTableRef } from '@/app/(app)/logs-page/components/logs-table';
import type { DevicePrimaryUserCard } from '../../hooks/use-device-primary-user-menu';
import type { Device } from '../../types/device.types';
import { DeviceInfoSection } from '../device-info-section';
import { DeviceTagsSection } from '../device-tags-section';

interface OverviewTabProps {
  /** Null while the device is read: the tab is drawn in the page's loading scope. */
  device: Device | null;
  /** The primary user the page read, beside the device; null while client identity is not on. */
  primaryUser: DevicePrimaryUserCard | null;
}

/**
 * Device Overview tab — the device summary grid (with its primary user, client identity), its tags, and the device-scoped
 * logs table. The logs table renders without its own header (`showHeader={false}`)
 * since this tab already provides the page context.
 */
export function OverviewTab({ device, primaryUser }: OverviewTabProps) {
  const searchParams = useSearchParams();
  const refreshParam = searchParams?.get('refresh');
  const logsTableRef = useRef<LogsTableRef>(null);

  // Use machineId as the primary device identifier for filtering logs.
  const deviceId = device?.machineId || device?.id;

  // Trigger a logs refresh when the `refresh` param changes (e.g. after running a script).
  useEffect(() => {
    if (refreshParam && logsTableRef.current) {
      const timer = setTimeout(() => {
        logsTableRef.current?.refresh();
      }, 100);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [refreshParam]);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <DeviceInfoSection device={device} primaryUser={primaryUser} />

      <DeviceTagsSection device={device} />

      {/* While the device is read the table is in the page's loading scope: it reads nothing and draws its rows. */}
      <LogsTable deviceId={deviceId} deviceScoped ref={logsTableRef} showHeader={false} />
    </div>
  );
}
