import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): a new profile only changes things: Manage on Devices, inside the profiles' View gate. */
export default function NewMdmProfileLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="DEVICES_MANAGE">{children}</AreaGate>;
}
