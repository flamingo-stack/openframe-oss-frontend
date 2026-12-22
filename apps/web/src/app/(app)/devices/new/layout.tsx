import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Add Device only changes things (its installer and install command enrol devices), so it needs
 * Manage on Devices, and Manage on Settings for the registration secret it reads; anyone else reads "Read-only access
 * to …" and the page, with its reads, is not mounted.
 */
export default function NewDeviceLayout({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="DEVICES_MANAGE">
      <AreaGate permission="SETTINGS_MANAGE">{children}</AreaGate>
    </AreaGate>
  );
}
