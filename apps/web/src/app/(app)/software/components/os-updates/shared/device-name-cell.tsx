'use client';

import { DeviceConnectivityIcon, DeviceTypeTile } from '@flamingo-stack/openframe-frontend-core/components/features';
import { ValueText } from '@/app/components/shared/value-text';

interface DeviceNameCellProps {
  /** Null while the device is read. */
  device: {
    readonly connectivity?: string | null;
    readonly lastSeen?: string | null;
    readonly type?: string | null;
  } | null;
  name: string | null;
}

/** The device beside its online mark, as the modals' lists draw it (designs P1d, U1d). */
export function DeviceNameCell({ device, name }: DeviceNameCellProps) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <DeviceConnectivityIcon
        connectivity={device?.connectivity}
        lastSeen={device?.lastSeen}
        legacyIcon={<DeviceTypeTile type={device?.type} />}
      />
      <ValueText value={name} />
    </div>
  );
}
