'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { DeviceOsUpdates } from '@/app/(app)/software/components/os-updates/device/device-os-updates';
import { useOsPatchingGate } from '@/app/(app)/software/components/os-updates/shared/use-os-patching-gate';
import type { Device } from '../../types/device.types';

/** The client's `osType` of a Windows device (the GraphQL `OsType` enum). */
const WINDOWS_OS_TYPE = 'WINDOWS';

/**
 * The OS update sections under the OS cards (designs D1, D1b, D1c), behind the `os-patching` flag and for a Windows
 * device only: an optional block, so nothing is drawn until the flag and the device have answered.
 */
export function OsTabUpdates({ device }: { device: Device | null }) {
  const gate = useOsPatchingGate();
  if (gate !== 'on' || !device || device.osType?.toUpperCase() !== WINDOWS_OS_TYPE) return null;
  return (
    <DeviceOsUpdates
      machineId={device.machineId}
      organizationId={device.organizationId ?? null}
      deviceName={getDeviceName(device) || device.machineId}
    />
  );
}
