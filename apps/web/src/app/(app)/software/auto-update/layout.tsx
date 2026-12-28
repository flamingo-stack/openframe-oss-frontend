import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): a title's Auto-update settings only change things (the form seeds its bundle on mount): Manage on Software. */
export default function SoftwareAutoUpdateLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SOFTWARE_MANAGE">{children}</AreaGate>;
}
