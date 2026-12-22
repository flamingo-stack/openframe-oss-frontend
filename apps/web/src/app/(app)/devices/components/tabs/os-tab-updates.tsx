'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { DeviceOsUpdates } from '@/app/(app)/software/components/os-updates/device/device-os-updates';
import { useOsPatchingGate } from '@/app/(app)/software/components/os-updates/shared/use-os-patching-gate';
import { OsType } from '@/generated/schema-enums';
import type { Device } from '../../types/device.types';

/**
 * The OS update sections under the OS cards (designs D1, D1b, D1c), behind the `os-patching` flag and for a Windows
 * device only: an optional block, so nothing is drawn until the flag and the device have answered.
 */
export function OsTabUpdates({ device, noticeSlot }: { device: Device | null; noticeSlot: HTMLElement | null }) {
  const gate = useOsPatchingGate();
  if (gate !== 'on' || !device || device.osType?.toUpperCase() !== OsType.WINDOWS) return null;
  return (
    <DeviceOsUpdates
      machineId={device.machineId}
      organizationId={device.organizationId ?? null}
      deviceName={getDeviceName(device) || device.machineId}
      noticeSlot={noticeSlot}
    />
  );
}
