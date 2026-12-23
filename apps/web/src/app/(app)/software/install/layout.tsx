import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): Install Software only changes things (it writes its draft bundle on mount): Manage on Software. */
export default function InstallSoftwareLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SOFTWARE_MANAGE">{children}</AreaGate>;
}
