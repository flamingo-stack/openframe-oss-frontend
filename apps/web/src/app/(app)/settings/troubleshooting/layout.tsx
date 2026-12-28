import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): Troubleshooting (device logs) need View on Devices; anyone else sees an access message (`AreaGate`). */
export default function SettingsTroubleshootingLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="DEVICES_VIEW">{children}</AreaGate>;
}
