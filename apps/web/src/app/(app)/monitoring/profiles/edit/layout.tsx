import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): editing a profile only changes things: Manage on Devices, inside the profiles' View gate. */
export default function EditMdmProfileLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="DEVICES_MANAGE">{children}</AreaGate>;
}
