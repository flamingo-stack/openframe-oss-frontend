import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): an OS update policy's form, new or existing, only changes things: Manage on Software. */
export default function OsPolicyLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SOFTWARE_MANAGE">{children}</AreaGate>;
}
