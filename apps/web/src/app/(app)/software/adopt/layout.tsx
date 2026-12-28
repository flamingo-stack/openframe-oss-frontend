import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): Adopt only changes things (it reinstalls the title on the picked devices): Manage on Software. */
export default function AdoptSoftwareLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SOFTWARE_MANAGE">{children}</AreaGate>;
}
